import assert from "node:assert/strict";
import test from "node:test";
import { ADVANCED_LABEL, advancedLabelMode, handleAdvancedLabelRequest, labelNewlyEligible } from "../server/advancedLabel.mjs";
import { resetFrontDeskCaches } from "../server/frontDesk.mjs";

// Synthetic studio and clients. Never contacts Mindbody.
const KEYS = ["CRON_SECRET", "ADVANCED_LABEL_MODE", "SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
test.beforeEach(() => { for (const key of KEYS) delete process.env[key]; resetFrontDeskCaches(); });
test.after(() => { for (const key of KEYS) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; });

const NOW = "2027-01-15T05:30:00";
// The last visit lands on `last`, the earlier ones on the days before it.
const history = (count, last = "2027-01-14") => Array.from({ length: count }, (_, i) => {
  const day = new Date(Date.parse(`${last}T12:00:00Z`) - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10);
  return { Id: i + 1, ClassId: i + 1, StartDateTime: `${day}T10:00:00` };
});

function studio(clients, { ignoreLabel = false, updateError = "" } = {}) {
  const calls = [];
  const deps = {
    getMindbodyActionToken: async () => "token",
    httpError: (status, message) => Object.assign(new Error(message), { status }),
    firstListByKey: (data, key) => data?.[key] || [],
    sendJson: (response, status, body) => Object.assign(response, { status, body }),
    async bookingRequest(path, { params = {}, body, method = "GET" }) {
      calls.push({ path, params, body, method });
      if (path === "/class/classes") return { Classes: [{ Id: 900, StartDateTime: "2027-01-14T18:00:00", EndDateTime: "2027-01-14T19:00:00", TotalBooked: 5 }] };
      if (path === "/class/classvisits") return { Class: { Visits: Object.entries(clients).map(([id, c]) => ({ ClientId: id, Missed: c.missed === true })) } };
      if (path === "/client/clientvisits") {
        if (clients[params["request.clientId"]].broken) throw new Error("down");
        return { Visits: clients[params["request.clientId"]].visits };
      }
      if (path === "/client/clients") return { Clients: params["request.clientIds"].filter((id) => clients[id]).map((id) => ({ Id: id, ClientType: clients[id].type || null })) };
      if (path === "/client/updateclient") {
        if (updateError) throw new Error(updateError);
        if (!ignoreLabel) clients[body.Client.Id].type = body.Client.ClientType;
        return { Client: {} };
      }
      throw new Error(`Unexpected ${path}`);
    }
  };
  return { deps, calls, writes: () => calls.filter((c) => c.path === "/client/updateclient") };
}
async function cron(deps, authorization) {
  const response = { setHeader() {} };
  await handleAdvancedLabelRequest({ headers: { authorization } }, response, deps);
  return response;
}

test("only clients who just reached 10 classes are labeled", async () => {
  const s = studio({
    1: { visits: history(9) },
    2: { visits: history(10) },
    3: { visits: history(12), type: { Id: 100000006, Name: "Cave All Access" } },
    4: { visits: history(80) },
    5: { visits: history(10), missed: true },
    6: { visits: history(11), type: { ...ADVANCED_LABEL } }
  });
  const result = await labelNewlyEligible(s.deps, NOW);
  assert.deepEqual(result.labeled, ["2", "3"]);
  assert.deepEqual(result.failed, []);
  assert.equal(result.date, "2027-01-14");
  assert.deepEqual(s.writes()[0].body, { Client: { Id: "2", ClientType: { Id: 100000008, Name: "10+ Classes" } }, CrossRegionalUpdate: false });
  // 1 schedule + 1 roster + 5 histories + 2 type reads + 2 updates.
  assert.equal(s.calls.length, 11);
});

test("types given by staff are not replaced", async () => {
  const s = studio({ 1: { visits: history(10), type: { Id: 7, Name: "Senior" } } });
  const result = await labelNewlyEligible(s.deps, NOW);
  assert.equal(s.writes().length, 0);
  assert.match(result.failed[0].reason, /Senior/);
});

test("a label Mindbody ignores or refuses is reported, not claimed", async () => {
  const ignored = await labelNewlyEligible(studio({ 1: { visits: history(10) }, 2: { visits: history(10) } }, { ignoreLabel: true }).deps, NOW);
  assert.deepEqual(ignored.labeled, []);
  assert.equal(ignored.failed.length, 2);
  resetFrontDeskCaches();
  const refused = await labelNewlyEligible(studio({ 1: { visits: history(10) } }, { updateError: "Denied" }).deps, NOW);
  assert.deepEqual(refused.failed, [{ clientId: "1", reason: "Denied" }]);
});

test("one unreadable history does not stop the others", async () => {
  const result = await labelNewlyEligible(studio({ 1: { broken: true }, 2: { visits: history(10) } }).deps, NOW);
  assert.deepEqual(result.labeled, ["2"]);
  assert.deepEqual(result.failed, [{ clientId: "1", reason: "down" }]);
});

test("clients labeled by hand are skipped using the saved counts", async (t) => {
  process.env.SUPABASE_URL = "https://label-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  t.mock.method(globalThis, "fetch", async () => Response.json([
    { client_id: "1", completed_count: 40, visits_synced_at: "2026-11-30T16:00:00Z" },
    { client_id: "2", completed_count: 10, visits_synced_at: "2027-01-10T16:00:00Z" },
    { client_id: "3", completed_count: 6, visits_synced_at: "2026-11-30T16:00:00Z" }
  ]));
  const s = studio({ 1: { visits: history(60) }, 2: { visits: history(10) }, 3: { visits: history(9) } });
  const result = await labelNewlyEligible(s.deps, NOW);
  assert.equal(result.checked, 2);
  assert.deepEqual(result.labeled, ["2"]);
});

test("it is off until switched on, and needs the cron secret", async () => {
  assert.deepEqual(advancedLabelMode({}), { mode: "off" });
  assert.deepEqual(advancedLabelMode({ ADVANCED_LABEL_MODE: "yes" }), { mode: "off" });
  assert.deepEqual(advancedLabelMode({ ADVANCED_LABEL_MODE: "test:" }), { mode: "off" });
  assert.deepEqual(advancedLabelMode({ ADVANCED_LABEL_MODE: "On" }), { mode: "on" });
  const s = studio({ 1: { visits: history(10) } });
  await assert.rejects(cron(s.deps, undefined), { status: 401 });
  process.env.CRON_SECRET = "right";
  await assert.rejects(cron(s.deps, "Bearer wrong"), { status: 401 });
  assert.deepEqual((await cron(s.deps, "Bearer right")).body, { mode: "off" });
  assert.equal(s.calls.length, 0);
});

test("test mode touches only the chosen client and shows before and after", async () => {
  process.env.CRON_SECRET = "right";
  process.env.ADVANCED_LABEL_MODE = "test:2";
  const s = studio({ 1: { visits: history(10) }, 2: { visits: history(1) } });
  const { status, body } = await cron(s.deps, "Bearer right");
  assert.equal(status, 200);
  assert.deepEqual(body, { mode: "test", clientId: "2", before: null, after: { ...ADVANCED_LABEL }, confirmed: true });
  assert.deepEqual(s.writes().map((c) => c.body.Client.Id), ["2"]);
  assert.equal(s.calls.length, 3);
});
