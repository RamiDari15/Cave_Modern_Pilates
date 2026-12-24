import assert from "node:assert/strict";
import test from "node:test";

import { handleLeaderboardRequest, leaderboardStatus, resetLeaderboardCaches, challengeId } from "../server/leaderboard.mjs";

// Mocked Mindbody: two members with finished challenge classes.
function mindbody(state, calls) {
  return async (path, { params }) => {
    calls.push(path);
    if (path === "/class/classes") return { Classes: state.classes };
    if (path === "/class/classvisits") return { Class: { Visits: state.rosters[params["request.classID"]] || [] } };
    if (path === "/client/clients") return { Clients: params["request.clientIds"].map((id) => state.people[id]) };
    if (path === "/client/activeclientmemberships") return { ClientMemberships: (state.plans[params["request.clientId"]] || []).map((Name) => ({ Name })) };
    throw new Error(`Unexpected ${path}`);
  };
}

function freshState() {
  return {
    classes: [
      { Id: 10, ClassDescription: { Name: "Cave Signature" }, StartDateTime: "2026-12-19T09:00:00", EndDateTime: "2026-12-19T09:50:00" },
      { Id: 11, ClassDescription: { Name: "Cave Signature" }, StartDateTime: "2026-12-20T09:00:00", EndDateTime: "2026-12-20T09:50:00" }
    ],
    rosters: { 10: [{ ClientId: "201" }, { ClientId: "202" }], 11: [{ ClientId: "201" }] },
    people: {
      201: { Id: "201", Status: "Active", FirstName: "Maya", LastName: "Khan" },
      202: { Id: "202", Status: "Active", FirstName: "Sara", LastName: "Odeh" }
    },
    plans: { 201: ["Unlimited Membership"], 202: ["Unlimited Membership"] }
  };
}

function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async read(id) { return rows.get(id) || null; },
    async lock(id, snapshot) { if (!rows.has(id)) rows.set(id, JSON.parse(JSON.stringify(snapshot))); }
  };
}

function deps(now, state, calls, store, extra = {}) {
  return {
    studioNow: () => now,
    getMindbodyActionToken: async () => "token",
    firstListByKey: (data, key) => data?.[key] || [],
    bookingRequest: mindbody(state, calls),
    finalResultsStore: store,
    ...extra
  };
}

function fakeResponse() {
  return {
    headers: {},
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    end(body) { this.raw = body; try { this.body = JSON.parse(body); } catch { this.body = null; } }
  };
}

async function get(path, d) {
  const response = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, response, new URL(`http://x${path}`), d);
  return response;
}

test("final standings show the whole day after the final day, then the challenge closes", () => {
  assert.equal(leaderboardStatus("2026-12-20T23:59:59"), "live");
  assert.equal(leaderboardStatus("2026-12-21T00:00:00"), "final");
  assert.equal(leaderboardStatus("2026-12-21T23:59:59"), "final");
  assert.equal(leaderboardStatus("2026-12-22T00:00:00"), "closed");
});

test("the first final board is locked and later Mindbody changes cannot change the winners", async () => {
  resetLeaderboardCaches();
  const store = memoryStore();
  const state = freshState();
  const calls = [];
  const first = await get("/api/leaderboard?phase=final", deps("2026-12-21T00:05:00", state, calls, store));
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.status, "final");
  assert.equal(first.body.locked, true);
  assert.deepEqual(first.body.leaders.map((row) => [row.name, row.classes]), [["Maya K.", 2], ["Sara O.", 1]]);
  assert.ok(store.rows.has(challengeId()));
  assert.match(first.headers["cache-control"], /s-maxage=300/);

  // Later: Maya's membership ends and staff edit a Dec 20 visit. A new server
  // instance (caches cleared) must still serve the locked standings.
  state.plans[201] = [];
  state.rosters[11] = [];
  resetLeaderboardCaches();
  const laterCalls = [];
  const later = await get("/api/leaderboard?phase=final", deps("2026-12-21T15:00:00", state, laterCalls, store));
  assert.deepEqual(later.body.leaders.map((row) => [row.name, row.classes]), [["Maya K.", 2], ["Sara O.", 1]]);
  assert.equal(laterCalls.length, 0, "no Mindbody calls once locked");
});

test("after it closes the page keeps the saved final standings with no Mindbody calls, and staff can still pull the breakdown", async () => {
  resetLeaderboardCaches();
  const store = memoryStore();
  const state = freshState();
  await get("/api/leaderboard?phase=final", deps("2026-12-21T00:05:00", state, [], store));
  resetLeaderboardCaches();

  const calls = [];
  const closed = await get("/api/leaderboard?phase=final", deps("2026-12-24T09:00:00", state, calls, store));
  assert.equal(closed.statusCode, 200);
  assert.equal(closed.body.status, "final");
  assert.deepEqual(closed.body.leaders.map((row) => [row.name, row.classes]), [["Maya K.", 2], ["Sara O.", 1]]);
  assert.equal(closed.body.audit, undefined, "no staff breakdown in the public copy");
  assert.equal(closed.body.countdown, undefined);
  assert.equal(closed.body.rankings, undefined);
  assert.match(closed.headers["cache-control"], /s-maxage=86400/);
  const mine = await get("/api/leaderboard?phase=final&mine=1", deps("2026-12-22T09:00:00", state, calls, store, { currentClientId: async () => "201" }));
  assert.equal(mine.statusCode, 410);
  assert.equal(calls.length, 0);

  const audit = await get("/api/leaderboard?audit=1", deps("2026-12-22T09:00:00", state, calls, store, { hasStaffSession: () => true }));
  assert.equal(audit.statusCode, 200);
  assert.equal(audit.body.clients.find((row) => row.clientId === "201").points, 2);
  assert.equal(calls.length, 0, "breakdown comes from the locked results");
});

test("after it closes, with no saved copy, the board is gone rather than rebuilt from Mindbody", async () => {
  resetLeaderboardCaches();
  const calls = [];
  const missing = await get("/api/leaderboard?phase=final", deps("2026-12-24T09:00:00", freshState(), calls, memoryStore()));
  assert.equal(missing.statusCode, 410);
  const noStore = await get("/api/leaderboard?phase=final", deps("2026-12-24T09:00:00", freshState(), calls, null));
  assert.equal(noStore.statusCode, 410);
  const original = console.error;
  console.error = () => {};
  try {
    const broken = { read: async () => { throw new Error("down"); }, lock: async () => {} };
    const failed = await get("/api/leaderboard?phase=final", deps("2026-12-24T09:00:00", freshState(), calls, broken));
    assert.equal(failed.statusCode, 410);
  } finally {
    console.error = original;
  }
  assert.equal(calls.length, 0);
});

test("without results storage the final board still works, unlocked", async () => {
  resetLeaderboardCaches();
  const response = await get("/api/leaderboard?phase=final", deps("2026-12-21T00:05:00", freshState(), [], null));
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.locked, undefined);
  assert.equal(response.body.leaders.length, 2);
});

test("a storage failure falls back to the live-built board", async () => {
  resetLeaderboardCaches();
  const broken = { read: async () => { throw new Error("table missing"); }, lock: async () => {} };
  const original = console.error;
  console.error = () => {};
  try {
    const response = await get("/api/leaderboard?phase=final", deps("2026-12-21T00:05:00", freshState(), [], broken));
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.leaders.length, 2);
  } finally {
    console.error = original;
  }
});
