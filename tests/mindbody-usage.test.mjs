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

test("flush logs one usage line per request", async () => {
  const lines = [];
  const context = { route: "/api/x", caller: "browser", counts: new Map([["/class/classes", 3], ["/usertoken/issue", 1]]) };
  await __test.flushMindbodyUsage(context, { log: (line) => lines.push(line) });
  assert.deepEqual(lines, ["[mindbody-usage] /api/x browser calls=4 /class/classesx3 /usertoken/issuex1"]);
  await __test.flushMindbodyUsage({ ...context, counts: new Map() }, { log: () => assert.fail("no calls, no line") });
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

test("only the 18th and 19th need the personal class list", async () => {
  const { isMemberEarlyReleaseWindow } = await import("../src/scheduleRelease.js");
  assert.equal(isMemberEarlyReleaseWindow("2026-12-17"), false);
  assert.equal(isMemberEarlyReleaseWindow("2026-12-18"), true);
  assert.equal(isMemberEarlyReleaseWindow("2026-12-19"), true);
  assert.equal(isMemberEarlyReleaseWindow("2026-12-20"), false);
});

test("front desk Mindbody reads are off unless FRONT_DESK_MINDBODY=on", async () => {
  const { frontDeskMindbodyPaused, handleFrontDeskRequest } = await import("../server/frontDesk.mjs");
  assert.equal(frontDeskMindbodyPaused({}), true);
  assert.equal(frontDeskMindbodyPaused({ FRONT_DESK_MINDBODY: "on" }), false);
  const saved = process.env.FRONT_DESK_MINDBODY;
  delete process.env.FRONT_DESK_MINDBODY;
  try {
    for (const path of ["/api/front-desk/sync", "/api/front-desk/dashboard", "/api/front-desk/client-search", "/api/front-desk/client"]) {
      let sent;
      const handled = await handleFrontDeskRequest({ method: "GET", headers: {} }, { setHeader() {} }, new URL(`http://x${path}`), {
        sendJson: (res, status, body) => { sent = { status, body }; },
        httpError: (status, message) => Object.assign(new Error(message), { status }),
        bookingRequest: () => assert.fail("no Mindbody call while paused")
      });
      assert.equal(handled, true);
      assert.equal(sent.status, 503);
      assert.equal(sent.body.code, "FRONT_DESK_PAUSED");
    }
  } finally {
    if (saved !== undefined) process.env.FRONT_DESK_MINDBODY = saved;
  }
});
