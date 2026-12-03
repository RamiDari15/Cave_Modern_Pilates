import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

import {
  clientMilestoneLadder,
  clientMilestoneProgress,
  isClientMilestone,
  nextClientMilestone,
  previousClientMilestone
} from "../src/milestones.js";

// Synthetic session and mocked Mindbody responses only. Nothing is booked or charged.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|FRONT_DESK_|SUPABASE_|SESSION_SECRET$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test",
  SESSION_SECRET: "client-milestones-test-secret",
  BOOKING_API_KEY: "client-milestones-test-key",
  BOOKING_SITE_ID: "client-milestones-test-studio",
  BOOKING_STAFF_TOKEN: "client-milestones-test-staff-token"
});
const originalExistsSync = fs.existsSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => (isEnvFile(path) ? false : originalExistsSync(path));
syncBuiltinESMExports();

const { handleApiRequest } = await import("../server/api.mjs");
const { resetFrontDeskCaches, studioLocalNow } = await import("../server/frontDesk.mjs");

test("client milestone ladder is 10, 25, 50, 100, 150, 200, then every 50", () => {
  const hits = Array.from({ length: 400 }, (_, i) => i + 1).filter(isClientMilestone);
  assert.deepEqual(hits, [10, 25, 50, 100, 150, 200, 250, 300, 350, 400]);
  assert.deepEqual([0, 9, 10, 24, 49, 99, 100, 199, 200, 249].map(nextClientMilestone), [10, 10, 25, 25, 50, 100, 150, 200, 250, 250]);
  assert.deepEqual([0, 9, 10, 24, 49, 99, 100, 199, 200, 249].map(previousClientMilestone), [0, 0, 10, 10, 25, 50, 100, 150, 200, 200]);
  assert.deepEqual(clientMilestoneLadder(0), [10, 25, 50, 100, 150]);
  assert.deepEqual(clientMilestoneLadder(23), [10, 25, 50, 100, 150]);
  assert.deepEqual(clientMilestoneLadder(37), [10, 25, 50, 100, 150]);
  assert.deepEqual(clientMilestoneLadder(120), [50, 100, 150, 200, 250]);
  assert.deepEqual(clientMilestoneLadder(212), [150, 200, 250, 300, 350]);
  assert.deepEqual(clientMilestoneLadder(460), [400, 450, 500, 550, 600]);
});

function numbered(count, { upcoming = 0, start = "2026-01-01" } = {}) {
  return Array.from({ length: count + upcoming }, (_, index) => {
    const day = new Date(Date.parse(`${start}T12:00:00Z`) + index * 86400000).toISOString().slice(0, 10);
    return { classNumber: index + 1, start: `${day}T09:00:00`, completed: index < count, className: "Reformer Flow" };
  });
}

test("progress shows count, distance to next goal, reached dates, and a booked milestone class", () => {
  const visits = numbered(23, { upcoming: 3 });
  const result = clientMilestoneProgress(visits, "2026-03-01T10:00:00");
  assert.equal(result.completedCount, 23);
  assert.equal(result.upcomingCount, 3);
  assert.equal(result.previousMilestone, 10);
  assert.equal(result.nextMilestone, 25);
  assert.equal(result.classesToNext, 2);
  assert.equal(Math.round(result.progress * 100), 87);
  assert.equal(result.firstClassDate, "2026-01-01");
  assert.deepEqual(result.reached, [{ milestone: 10, date: "2026-01-10" }]);
  assert.equal(result.ladder[0].reached, true);
  assert.equal(result.ladder[0].date, "2026-01-10");
  assert.equal(result.ladder[1].reached, false);
  assert.deepEqual(result.nextMilestoneBooking, { start: "2026-01-25T09:00:00", className: "Reformer Flow" });
  assert.equal(result.recentMilestone, null, "a milestone from weeks ago is not celebrated again");
});

test("a milestone reached in the last two weeks is flagged for celebration", () => {
  const result = clientMilestoneProgress(numbered(25, { start: "2026-11-05" }), "2026-12-03T10:00:00");
  assert.deepEqual(result.recentMilestone, { milestone: 25, date: "2026-11-29" });
  assert.equal(result.progress, 0);
  assert.equal(result.nextMilestone, 50);
});

test("a brand new client starts at zero with 10 as the first goal", () => {
  const result = clientMilestoneProgress([], "2026-12-03T10:00:00");
  assert.equal(result.completedCount, 0);
  assert.equal(result.nextMilestone, 10);
  assert.equal(result.classesToNext, 10);
  assert.equal(result.progress, 0);
  assert.equal(result.firstClassDate, "");
  assert.equal(result.ladder.every((step) => !step.reached), true);
});

function sessionCookie(payload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300, ...payload })), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}

async function call(path, cookie, method = "GET") {
  const req = Readable.from([]);
  Object.assign(req, { url: path, method, headers: { host: "localhost", origin: "http://localhost", ...(cookie ? { cookie } : {}) }, socket: { remoteAddress: "client-milestones-test" } });
  const headers = new Map();
  let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output || "{}") };
}

test("GET /api/client/milestones counts the signed-in client's finished classes only", async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const now = studioLocalNow();
  const tomorrow = new Date(Date.parse(`${now.slice(0, 10)}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const visits = [
    ...Array.from({ length: 24 }, (_, i) => ({ Id: `v${i}`, ClassId: 100 + i, StartDateTime: `2025-02-${String(1 + i).padStart(2, "0")}T09:00:00`, Name: "Reformer Flow" })),
    { Id: "late", ClassId: 900, StartDateTime: "2025-03-01T09:00:00", LateCancelled: true },
    { Id: "miss", ClassId: 901, StartDateTime: "2025-03-02T09:00:00", Missed: true },
    { Id: "next", ClassId: 902, StartDateTime: `${tomorrow}T08:30:00`, Name: "Sculpt" }
  ];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    calls.push(url);
    assert.equal(options.headers.Authorization, "Bearer client-milestones-test-staff-token");
    if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" } });
    if (url.pathname.endsWith("/client/clientvisits")) {
      assert.equal(url.searchParams.get("request.clientId"), "42");
      return Response.json({ Visits: visits, PaginationResponse: { TotalResults: visits.length } });
    }
    throw new Error(`Unexpected request ${url.pathname}`);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    fs.existsSync = originalExistsSync;
    syncBuiltinESMExports();
  });
  resetFrontDeskCaches();

  const anonymous = await call("/api/client/milestones");
  assert.equal(anonymous.status, 401);

  const cookie = sessionCookie({ authMode: "created-client", clientId: "42", user: { email: "milestones-test@example.invalid" } });
  const result = await call("/api/client/milestones", cookie);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.completedCount, 24);
  assert.equal(result.body.data.nextMilestone, 25);
  assert.equal(result.body.data.classesToNext, 1);
  assert.equal(result.body.data.nextMilestoneBooking.className, "Sculpt");
  assert.deepEqual(result.body.data.reached.map((item) => item.milestone), [10]);

  const again = await call("/api/client/milestones", cookie);
  assert.equal(again.body.data.completedCount, 24);
  assert.equal(calls.filter((url) => url.pathname.endsWith("/client/clientvisits")).length, 1, "repeat views reuse the 10-minute visit cache");

  const wrongMethod = await call("/api/client/milestones", cookie, "POST");
  assert.equal(wrongMethod.status, 405);
});
