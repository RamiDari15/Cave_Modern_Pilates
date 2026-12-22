import test from "node:test";
import assert from "node:assert/strict";
import { callerKind, recordMindbodyCall, runWithMindbodyUsage, usageRows, __test } from "../server/mindbodyUsage.mjs";
import { scheduleEarlyAccess, resetScheduleEarlyAccess } from "../server/api.mjs";

test("counts Mindbody calls per request by endpoint", async () => {
  let seen;
  await runWithMindbodyUsage("/api/mindbody/classes", "browser", async () => {
    recordMindbodyCall("/class/classes");
    recordMindbodyCall("/class/classes?x=1");
    recordMindbodyCall("/usertoken/issue");
    seen = usageRows(__test.requestContext.getStore(), new Date("2026-12-22T09:41:12Z"));
  });
  assert.deepEqual(seen, [
    { hour: "2026-12-22T09:00:00.000Z", route: "/api/mindbody/classes", endpoint: "/class/classes", caller: "browser", calls: 2 },
    { hour: "2026-12-22T09:00:00.000Z", route: "/api/mindbody/classes", endpoint: "/usertoken/issue", caller: "browser", calls: 1 }
  ]);
});

test("calls outside a request are ignored and requests stay separate", async () => {
  recordMindbodyCall("/class/classes");
  const sizes = [];
  await Promise.all(["/a", "/b"].map((route, index) => runWithMindbodyUsage(route, "app", async () => {
    for (let i = 0; i <= index; i += 1) { await new Promise((r) => setTimeout(r, 1)); recordMindbodyCall("/x"); }
    sizes.push([route, __test.requestContext.getStore().counts.get("/x")]);
  })));
  assert.deepEqual(sizes.sort(), [["/a", 1], ["/b", 2]]);
});

test("flush posts counts to Supabase and never throws", async () => {
  const posts = [];
  const context = { route: "/api/x", caller: "browser", counts: new Map([["/class/classes", 3]]) };
  await __test.flushMindbodyUsage(context, { config: { url: "https://db.example", key: "k" }, fetch: async (url, init) => { posts.push([url, JSON.parse(init.body)]); return { ok: true }; } });
  assert.equal(posts[0][0], "https://db.example/rest/v1/rpc/record_mindbody_api_usage");
  assert.equal(posts[0][1].rows[0].calls, 3);
  await __test.flushMindbodyUsage(context, { config: { url: "https://db.example", key: "k" }, fetch: async () => { throw new Error("down"); } });
  await __test.flushMindbodyUsage({ ...context, counts: new Map() }, { config: null, fetch: () => assert.fail("no calls, no post") });
});

test("caller kind", () => {
  assert.equal(callerKind({ headers: { "user-agent": "Mozilla/5.0 (iPhone)" } }), "browser");
  assert.equal(callerKind({ headers: { "user-agent": "CaveApp/12 CFNetwork/1490 Darwin/23" } }), "app");
  assert.equal(callerKind({ headers: { "user-agent": "okhttp/4.12" } }), "app");
  assert.equal(callerKind({ headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" } }), "bot");
  assert.equal(callerKind({ headers: { "user-agent": "vercel-cron/1.0" } }), "cron");
  assert.equal(callerKind({ headers: {} }), "unknown");
});

test("schedule early access is looked up once per client within its window", async () => {
  resetScheduleEarlyAccess();
  let lookups = 0;
  const member = async () => { lookups += 1; return { activeMemberships: [{}] }; };
  const nonMember = async () => { lookups += 1; return { activeMemberships: [] }; };
  const t = Date.parse("2026-12-22T15:00:00Z");
  assert.equal(await scheduleEarlyAccess("1", {}, { lookup: member, nowMs: t }), true);
  assert.equal(await scheduleEarlyAccess("1", {}, { lookup: member, nowMs: t + 9 * 60_000 }), true);
  assert.equal(lookups, 1);
  await scheduleEarlyAccess("1", {}, { lookup: member, nowMs: t + 11 * 60_000 });
  assert.equal(lookups, 2);
  assert.equal(await scheduleEarlyAccess("2", {}, { lookup: nonMember, nowMs: t }), false);
  await scheduleEarlyAccess("2", {}, { lookup: member, nowMs: t + 60_000 });
  assert.equal(lookups, 3);
  assert.equal(await scheduleEarlyAccess("2", {}, { lookup: member, nowMs: t + 3 * 60_000 }), true);
  assert.equal(lookups, 4);
});
