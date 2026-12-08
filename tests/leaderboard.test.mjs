import assert from "node:assert/strict";
import test from "node:test";

import { leaderboardName } from "../src/leaderboardConfig.js";
import { handleLeaderboardRequest, leaderboardStatus, rankLeaders, resetLeaderboardCaches } from "../server/leaderboard.mjs";

// Mocked Mindbody responses only.
const classes = [
  { Id: 1, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-05T09:00:00", EndDateTime: "2026-12-05T09:50:00" }, // before the start: ignored
  { Id: 2, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-06T09:00:00", EndDateTime: "2026-12-06T09:50:00" },
  { Id: 3, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-07T09:00:00", EndDateTime: "2026-12-07T09:50:00" },
  { Id: 4, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-07T18:00:00", EndDateTime: "2026-12-07T18:50:00" }, // not finished yet
  { Id: 5, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-07T08:00:00", EndDateTime: "2026-12-07T08:50:00", IsCanceled: true }
];
const rosters = {
  1: [{ SignedIn:true, ClientId: "101" }, { SignedIn:true, ClientId: "102" }],
  2: [{ SignedIn:true, ClientId: "101" }, { SignedIn:true, ClientId: "102", LateCancelled: true }, { SignedIn:true, ClientId: "103" }],
  3: [{ SignedIn:true, ClientId: "101" }, { SignedIn:true, ClientId: "103" }, { SignedIn:true, ClientId: "104", Missed: true }],
  4: [{ SignedIn:true, ClientId: "102" }]
};
const people = {
  101: { Id: "101", MembershipStatus: "Active", FirstName: "amira", LastName: "Haddad" },
  102: { Id: "102", MembershipStatus: "Active", FirstName: "Dana", LastName: "Ray" },
  103: { Id: "103", MembershipStatus: "Active", FirstName: "Lina Marie", LastName: "saleh" },
  104: { Id: "104", MembershipStatus: "Active", FirstName: "Noor", LastName: "Ali" }
};

// Active plans per client (default: a real membership).
const plans = {};

function fakeDeps(now, calls) {
  return {
    studioNow: () => now,
    getMindbodyActionToken: async () => "token",
    firstListByKey: (data, key) => data?.[key] || [],
    bookingRequest: async (path, { params }) => {
      calls.push(path);
      if (path === "/class/classes") return { Classes: classes, PaginationResponse: { TotalResults: classes.length } };
      if (path === "/class/classvisits") return { Class: { Visits: rosters[params["request.classID"]] || [] } };
      if (path === "/client/clients") return { Clients: params["request.clientIds"].map((id) => people[id]) };
      if (path === "/client/activeclientmemberships") return { ClientMemberships: (plans[params["request.clientId"]] || ["Unlimited Membership-3 Months Contract"]).map((Name) => ({ Name })) };
      throw new Error(`Unexpected ${path}`);
    }
  };
}

function fakeResponse() {
  return {
    headers: {},
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    end(body) {
      this.body = JSON.parse(body);
    }
  };
}

async function request(now, calls = []) {
  const response = fakeResponse();
  const handled = await handleLeaderboardRequest({ method: "GET" }, response, new URL("http://x/api/leaderboard"), fakeDeps(now, calls));
  assert.equal(handled, true);
  return response;
}

test("names show first name and last initial only", () => {
  assert.equal(leaderboardName("amira", "Haddad"), "Amira H.");
  assert.equal(leaderboardName("Lina Marie", "saleh"), "Lina S.");
  assert.equal(leaderboardName("Dana", ""), "Dana");
  assert.equal(leaderboardName("", ""), "Cave client");
});

test("status follows the Dec 6 to Dec 20 window", () => {
  assert.equal(leaderboardStatus("2026-12-05T23:59:59"), "upcoming");
  assert.equal(leaderboardStatus("2026-12-06T00:00:00"), "live");
  assert.equal(leaderboardStatus("2026-12-20T23:59:59"), "live");
  assert.equal(leaderboardStatus("2026-12-21T00:00:00"), "final");
});

test("before the start the board is empty and Mindbody is not called", async () => {
  resetLeaderboardCaches();
  const calls = [];
  const response = await request("2026-11-19T10:00:00", calls);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.status, "upcoming");
  assert.deepEqual(response.body.leaders, []);
  assert.deepEqual(calls, []);
});

test("scores completed classes from Dec 6 and deducts no-shows, skipping cancels", async () => {
  resetLeaderboardCaches();
  const response = await request("2026-12-07T12:00:00");
  const body = response.body;
  assert.equal(body.status, "live");
  assert.match(response.headers["cache-control"], /s-maxage=/);
  assert.deepEqual(body.leaders.map(({ name, classes, position }) => ({ name, classes, position })), [
    { name: "Amira H.", classes: 2, position: 1 },
    { name: "Lina S.", classes: 2, position: 2 }
  ]);
  assert.equal(body.totalClasses, 4);
  // Noor only has a no-show (-1), so she stays off the public board.
  assert.equal(body.participants, 2);
  assert.doesNotMatch(JSON.stringify(body), /Noor/);
  assert.equal(body.classesHeld, 2);
  const text = JSON.stringify(body);
  assert.doesNotMatch(text, /Haddad|saleh|"101"|clientId/);
});

test("ties go to whoever reached the total first", () => {
  const ranked = rankLeaders(
    new Map([
      ["a", ["2026-12-06T09:00:00", "2026-12-08T09:00:00"]],
      ["b", ["2026-12-06T10:00:00", "2026-12-07T09:00:00"]],
      ["c", ["2026-12-06T11:00:00"]]
    ]),
    new Map([["a", "Ann A."], ["b", "Bea B."], ["c", "Cy C."]])
  );
  assert.deepEqual(ranked.map((row) => row.name), ["Bea B.", "Ann A.", "Cy C."]);
});

test("before launch, ?preview=1 scores the last two weeks of real classes", async () => {
  resetLeaderboardCaches();
  const calls = [];
  const response = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, response, new URL("http://x/api/leaderboard?preview=1"), fakeDeps("2026-12-05T12:00:00", calls));
  assert.equal(response.body.status, "preview");
  assert.equal(response.body.windowFrom, "2026-11-22");
  assert.ok(calls.includes("/class/classes"));
  // Dec 5 class counts in the preview window; Dec 6+ classes are in the future.
  assert.deepEqual(response.body.leaders.map((row) => row.name), ["Amira H.", "Dana R."]);
});

test("a roster Mindbody won't return is retried, then skipped instead of failing the board", async () => {
  resetLeaderboardCaches();
  const deps = fakeDeps("2026-12-07T12:00:00", []);
  const realRequest = deps.bookingRequest;
  let classThreeTries = 0;
  deps.bookingRequest = async (path, options) => {
    if (path === "/class/classvisits" && options.params["request.classID"] === 3) {
      classThreeTries += 1;
      const error = new Error("Too many requests");
      error.status = 429;
      throw error;
    }
    return realRequest(path, options);
  };
  const realError = console.error;
  console.error = () => {};
  const response = fakeResponse();
  try {
    await handleLeaderboardRequest({ method: "GET" }, response, new URL("http://x/api/leaderboard"), deps);
  } finally {
    console.error = realError;
  }
  assert.equal(classThreeTries, 3);
  assert.equal(response.statusCode ?? 200, 200);
  assert.deepEqual(response.body.leaders.map(({ name, classes }) => ({ name, classes })), [
    { name: "Amira H.", classes: 1 },
    { name: "Lina S.", classes: 1 }
  ]);
});

test("resolves missing names from paginated clients and limits the public board to 50", async () => {
  resetLeaderboardCaches();
  const deps = fakeDeps("2026-12-07T12:00:00", []);
  const original = deps.bookingRequest;
  deps.bookingRequest = async (path, options) => {
    if (path === "/class/classvisits") return { Visits: Array.from({length:60}, (_,i) => ({SignedIn:true, ClientId:String(i+1)})) };
    if (path === "/client/clients") return { Clients: options.params["request.clientIds"] ? [] : Array.from({length:60}, (_,i) => ({Id:String(i+1), MembershipStatus: "Active", FirstName:`Member${i+1}`, LastName:"Cave"})) };
    return original(path, options);
  };
  const publicResponse = fakeResponse();
  await handleLeaderboardRequest({method:"GET"}, publicResponse, new URL("http://x/api/leaderboard"), deps);
  assert.equal(publicResponse.body.leaders.length,50);
  assert.equal(publicResponse.body.participants,60);
  assert.ok(publicResponse.body.leaders.every(row => row.name.startsWith("Member")));
  assert.equal(publicResponse.body.rankings,undefined);
  deps.currentClientId = async () => "9";
  const personal = fakeResponse();
  await handleLeaderboardRequest({method:"GET"}, personal, new URL("http://x/api/leaderboard?mine=1"), deps);
  assert.ok(personal.body.yourRank.position > 50);
  assert.equal(personal.headers["cache-control"],"private, no-store");
  deps.currentClientId = async () => null;
  const anonymous = fakeResponse();
  await handleLeaderboardRequest({method:"GET"}, anonymous, new URL("http://x/api/leaderboard?mine=1"), deps);
  assert.equal(anonymous.body.yourRank,null);
});

 test("nonmembers receive Countdown progress but no member rank", async () => {
  resetLeaderboardCaches();
  const old = people[101].MembershipStatus;
  people[101].MembershipStatus = "Terminated";
  try {
    const deps = fakeDeps("2026-12-07T12:00:00", []);
    deps.currentClientId = async () => "101";
    const response = fakeResponse();
    await handleLeaderboardRequest({method:"GET"}, response, new URL("http://x/api/leaderboard?mine=1"), deps);
    assert.equal(response.body.yourRank.position, null);
    const publicResponse = await request("2026-12-07T12:00:00");
    assert.equal(publicResponse.body.leaders.some(row => row.name === "Amira H."), false);
    assert.equal(response.body.countdown.completed, 2);
  } finally { people[101].MembershipStatus = old; resetLeaderboardCaches(); }
});

test("membership comes from Mindbody's Client.Status, and a finished class counts without a check-in", async () => {
  resetLeaderboardCaches();
  const deps = fakeDeps("2026-12-07T12:00:00", []);
  const realRequest = deps.bookingRequest;
  deps.bookingRequest = async (path, options) => {
    if (path === "/class/classvisits") return { Class: { Visits: [{ ClientId: "201" }, { ClientId: "202" }] } };
    if (path === "/client/clients") {
      return { Clients: [
        { Id: "201", Status: "Active", FirstName: "Maya", LastName: "Kim" },
        { Id: "202", Status: "Non-Member", FirstName: "Rita", LastName: "Lee" }
      ] };
    }
    return realRequest(path, options);
  };
  const response = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, response, new URL("http://x/api/leaderboard"), deps);
  assert.deepEqual(response.body.leaders.map(({ name, classes }) => ({ name, classes })), [{ name: "Maya K.", classes: 2 }]);
  assert.equal(response.body.totalClasses, 4);
});

test("preview cache cannot carry scores into December 6", async () => {
  resetLeaderboardCaches();
  const preview = fakeResponse();
  await handleLeaderboardRequest({method:"GET"}, preview, new URL("http://x/api/leaderboard?preview=1"), fakeDeps("2026-12-05T12:00:00", []));
  assert.ok(preview.body.totalClasses > 0);
  const launch = await request("2026-12-06T00:00:00");
  assert.equal(launch.body.status, "live");
  assert.equal(launch.body.windowFrom, "2026-12-06");
  assert.equal(launch.body.totalClasses, 0);
  assert.deepEqual(launch.body.leaders, []);
});

test("refreshes share work; recent rosters refresh every 3 minutes, older days every 6 hours", async () => {
  resetLeaderboardCaches();
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  const calls = [];
  // Class 3 ended at 09:50 today (40 minutes ago); class 2 was yesterday.
  const deps = { ...fakeDeps("2026-12-07T10:30:00", calls), currentClientId: async () => "101" };
  const original = deps.bookingRequest;
  let corrected = false;
  deps.bookingRequest = async (path, options) => {
    if (corrected && path === "/class/classvisits" && Number(options.params["request.classID"]) === 2) {
      calls.push(path);
      return {Class:{Visits:[]}};
    }
    return original(path, options);
  };
  const run = async (query = "") => {
    const response = fakeResponse();
    await handleLeaderboardRequest({method:"GET"}, response, new URL(`http://x/api/leaderboard${query}`), deps);
    return response;
  };
  const rosterReads = () => calls.filter(p=>p==="/class/classvisits").length;
  try {
    const responses = await Promise.all(Array.from({length:10},() => run()));
    assert.equal(calls.filter(p=>p==="/class/classes").length,1);
    assert.equal(rosterReads(),2);
    assert.equal(responses[0].body.totalClasses,4);
    clock += 2 * 60 * 1000;
    const cached = await run();
    assert.match(cached.headers['cache-control'], /s-maxage=50/);
    // Stale copies are served at once and rebuilt in the background; the page
    // refetches when its copy is older than one refresh cycle.
    assert.match(cached.headers['cache-control'], /stale-while-revalidate=3600/);
    assert.doesNotMatch(cached.headers['cache-control'], /must-revalidate/);
    corrected = true;
    clock += 60 * 1000 + 1;
    // A personal-rank request reuses a board up to 5 minutes old.
    const callsBefore = calls.length;
    const personal = await run("?mine=1");
    assert.equal(personal.body.signedIn, true);
    assert.equal(calls.length, callsBefore);
    const freshToday = await run();
    assert.equal(rosterReads(),3, "only today's recent class is re-read");
    assert.equal(freshToday.body.totalClasses,4);
    clock += 15 * 60 * 1000;
    await run();
    assert.equal(rosterReads(),4, "yesterday's roster is not re-read after 15 minutes");
    clock += 6 * 60 * 60 * 1000;
    const correctedPast = await run();
    assert.equal(correctedPast.body.totalClasses,2);
  } finally {Date.now=realNow;resetLeaderboardCaches();}
});

test("roster refresh intervals follow how long ago the class ended", async () => {
  const { rosterTtlMs } = await import("../server/leaderboard.mjs");
  const item = (start, end) => ({ start, end });
  assert.equal(rosterTtlMs(item("2026-12-07T09:00:00", "2026-12-07T09:50:00"), "2026-12-07T11:00:00"), 3 * 60 * 1000 - 10 * 1000);
  assert.equal(rosterTtlMs(item("2026-12-07T08:00:00", "2026-12-07T08:50:00"), "2026-12-07T11:00:00"), 30 * 60 * 1000);
  assert.equal(rosterTtlMs(item("2026-12-06T18:00:00", "2026-12-06T18:50:00"), "2026-12-07T00:30:00"), 6 * 60 * 60 * 1000);
  assert.equal(rosterTtlMs(item("2026-12-06T23:00:00", "2026-12-06T23:50:00"), "2026-12-07T00:30:00"), 3 * 60 * 1000 - 10 * 1000);
});

test("IDs Mindbody cannot name trigger the full client scan at most once per 6 hours", async () => {
  resetLeaderboardCaches();
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  const calls = [];
  const deps = fakeDeps("2026-12-07T12:00:00", calls);
  const original = deps.bookingRequest;
  deps.bookingRequest = async (path, options) => {
    if (path === "/client/clients" && !options.params["request.clientIds"]) { calls.push("scan"); return { Clients: [] }; }
    if (path === "/client/clients") { calls.push(path); return { Clients: options.params["request.clientIds"].filter((id) => id !== "103").map((id) => people[id]) }; }
    return original(path, options);
  };
  const run = async () => { const response = fakeResponse(); await handleLeaderboardRequest({method:"GET"}, response, new URL("http://x/api/leaderboard"), deps); return response; };
  try {
    await run();
    assert.equal(calls.filter((p) => p === "scan").length, 1);
    clock += 61 * 60 * 1000;
    await run();
    assert.equal(calls.filter((p) => p === "scan").length, 1);
    clock += 6 * 60 * 60 * 1000;
    await run();
    assert.equal(calls.filter((p) => p === "scan").length, 2);
  } finally { Date.now = realNow; resetLeaderboardCaches(); }
});

test("?practice=1 scores the last 30 days with the real rules, before or during the challenge", async () => {
  resetLeaderboardCaches();
  const before = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, before, new URL("http://x/api/leaderboard?practice=1"), fakeDeps("2026-12-05T12:00:00", []));
  assert.equal(before.body.status, "practice");
  assert.equal(before.body.windowFrom, "2026-11-06");
  assert.equal(before.body.windowTo, "2026-12-05");
  assert.deepEqual(before.body.leaders.map((row) => row.name), ["Amira H.", "Dana R."]);
  assert.equal(before.body.audit, undefined);

  // During the challenge the practice board and the real board stay separate.
  resetLeaderboardCaches();
  const deps = fakeDeps("2026-12-07T12:00:00", []);
  const practice = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, practice, new URL("http://x/api/leaderboard?practice=1"), deps);
  const live = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, live, new URL("http://x/api/leaderboard"), deps);
  assert.equal(practice.body.status, "practice");
  assert.equal(practice.body.windowFrom, "2026-11-08");
  assert.equal(live.body.status, "live");
  assert.equal(live.body.windowFrom, "2026-12-06");
  // The Dec 5 class counts for practice but never for the real board.
  assert.equal(practice.body.leaders.find((row) => row.name === "Amira H.").classes, 3);
  assert.equal(live.body.leaders.find((row) => row.name === "Amira H.").classes, 2);
});

test("the staff breakdown needs the front desk session and lists every client's visits", async () => {
  resetLeaderboardCaches();
  const locked = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, locked, new URL("http://x/api/leaderboard?practice=1&audit=1"), fakeDeps("2026-12-07T12:00:00", []));
  assert.equal(locked.statusCode, 401);
  assert.equal(locked.body.clients, undefined);

  const deps = { ...fakeDeps("2026-12-07T12:00:00", []), hasStaffSession: () => true };
  const audit = fakeResponse();
  await handleLeaderboardRequest({ method: "GET" }, audit, new URL("http://x/api/leaderboard?audit=1"), deps);
  assert.equal(audit.statusCode, 200);
  assert.match(audit.headers["cache-control"], /no-store/);
  const byId = Object.fromEntries(audit.body.clients.map((row) => [row.clientId, row]));
  assert.equal(byId["101"].name, "amira Haddad");
  assert.equal(byId["101"].points, 2);
  assert.equal(byId["101"].reformerClasses, 2);
  assert.equal(byId["102"].lateCancels, 1);
  assert.equal(byId["102"].points, 0);
  assert.equal(byId["104"].noShows, 1);
  assert.equal(byId["104"].points, -1);
  assert.deepEqual(byId["104"].visits.map((visit) => visit.outcome), ["no-show"]);

  const csv = fakeResponse();
  csv.end = function (body) { this.body = body; };
  await handleLeaderboardRequest({ method: "GET" }, csv, new URL("http://x/api/leaderboard?audit=1&format=csv"), deps);
  assert.match(csv.headers["content-type"], /text\/csv/);
  assert.match(csv.body, /^Mindbody ID,Name,Member/);
  assert.match(csv.body, /101,amira Haddad,yes,Unlimited Membership-3 Months Contract,1,2,2,0,0,0,/);
});

test("clients on the intro offer stay off the member board but keep their Countdown progress", async () => {
  resetLeaderboardCaches();
  plans["103"] = ["THE CAVE INTRO | 14 DAYS UNLIMITED"];
  plans["104"] = ["THE CAVE INTRO | 14 DAYS UNLIMITED", "Unlimited Membership-12 Months Contract"];
  try {
    const deps = { ...fakeDeps("2026-12-07T12:00:00", []), hasStaffSession: () => true };
    const board = fakeResponse();
    await handleLeaderboardRequest({ method: "GET" }, board, new URL("http://x/api/leaderboard"), deps);
    // Noor is a real member but at -1 (no-show only), so she is not shown.
    assert.deepEqual(board.body.leaders.map((row) => row.name), ["Amira H."]);
    // Lina's reformer classes still count toward the totals and the Countdown.
    assert.equal(board.body.totalClasses, 4);
    const audit = fakeResponse();
    await handleLeaderboardRequest({ method: "GET" }, audit, new URL("http://x/api/leaderboard?audit=1"), deps);
    const lina = audit.body.clients.find((row) => row.clientId === "103");
    assert.equal(lina.member, false);
    assert.equal(lina.mindbodyStatusActive, true);
    assert.equal(lina.reformerClasses, 2);
    assert.deepEqual(lina.memberships, ["THE CAVE INTRO | 14 DAYS UNLIMITED"]);
  } finally {
    delete plans["103"];
    delete plans["104"];
  }
});

test("members at 0 points never appear on the public board or in its JSON", async () => {
  resetLeaderboardCaches();
  const saved = { classes: classes.slice(), rosters: { ...rosters } };
  // 105 took only a stretch class (0 points); 106 took a class and then no-showed (net 0).
  classes.push(
    { Id: 6, ClassDescription: {Name:"Cave Stretch"}, StartDateTime: "2026-12-06T11:00:00", EndDateTime: "2026-12-06T11:50:00" },
    { Id: 7, ClassDescription: {Name:"Cave Signature"}, StartDateTime: "2026-12-07T07:00:00", EndDateTime: "2026-12-07T07:50:00" }
  );
  rosters[6] = [{ SignedIn:true, ClientId: "105" }];
  rosters[2] = [...rosters[2], { SignedIn:true, ClientId: "106" }];
  rosters[7] = [{ SignedIn:true, ClientId: "106", Missed: true }];
  people[105] = { Id: "105", MembershipStatus: "Active", FirstName: "Sara", LastName: "Khalil" };
  people[106] = { Id: "106", MembershipStatus: "Active", FirstName: "Maya", LastName: "Odeh" };
  try {
    const body = (await request("2026-12-07T12:00:00")).body;
    assert.deepEqual(body.leaders.map((row) => row.name), ["Amira H.", "Lina S."]);
    assert.ok(body.leaders.every((row) => row.classes > 0));
    assert.equal(body.participants, 2);
    assert.doesNotMatch(JSON.stringify(body), /Sara|Maya|Noor|Khalil|Odeh/);
  } finally {
    classes.length = 0; classes.push(...saved.classes);
    for (const key of Object.keys(rosters)) delete rosters[key];
    Object.assign(rosters, saved.rosters);
    delete people[105]; delete people[106];
  }
});
