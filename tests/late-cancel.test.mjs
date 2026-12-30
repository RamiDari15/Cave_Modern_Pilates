import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { decideLateCancel, lateCancelApplies } from "../server/lateCancel.mjs";

test("LATE_CANCEL_MODE: off by default, one test client, or everyone", () => {
  assert.equal(lateCancelApplies("42", {}), false);
  for (const value of ["off", "", "true", "test:", "test:7"]) assert.equal(lateCancelApplies("42", { LATE_CANCEL_MODE: value }), false, value);
  assert.equal(lateCancelApplies("42", { LATE_CANCEL_MODE: "test:42" }), true);
  assert.equal(lateCancelApplies("42", { LATE_CANCEL_MODE: " ON " }), true);
});

test("the 12-hour line and failed lookups", async () => {
  const env = { LATE_CANCEL_MODE: "on" };
  const now = Date.parse("2026-12-08T15:00:00Z"); // 9 AM in Chicago
  const decide = (start, clientSaidLate) => decideLateCancel({ clientId: "42", clientSaidLate, env, now, lookupStart: async () => start });
  assert.deepEqual(await decide("2026-12-08T20:59:00", true), { late: true, needsConfirm: false });
  assert.deepEqual(await decide("2026-12-08T21:00:00", false), { late: false, needsConfirm: false });
  assert.deepEqual(await decide("2026-12-08T20:59:00", false), { late: false, needsConfirm: true });
  assert.deepEqual(await decide("2026-12-08T20:59:00", undefined), { late: false, needsConfirm: false });
  assert.deepEqual(await decide("2026-12-08T08:00:00", true), { late: true, needsConfirm: false });
  assert.deepEqual(await decide("", true), { late: false, needsConfirm: false });
  const failed = await decideLateCancel({ clientId: "42", env, now, lookupStart: async () => { throw new Error("down"); } });
  assert.deepEqual(failed, { late: false, needsConfirm: false });
});

// Synthetic member and Mindbody. Never contacts a real service or charges anyone.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SUPABASE_|VITE_SUPABASE_|SESSION_SECRET$|LATE_CANCEL_MODE$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "late-cancel-test-secret", BOOKING_API_KEY: "test-key",
  BOOKING_SITE_ID: "test-studio", BOOKING_LOCATION_ID: "1", BOOKING_STAFF_TOKEN: "test-staff-token", BOOKING_TEST_MODE: "true"
});
const realExists = fs.existsSync, realRead = fs.readFileSync, realFetch = globalThis.fetch;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : realExists(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : realRead(path, ...options);
syncBuiltinESMExports();
const { handleApiRequest } = await import("../server/api.mjs");

let start = "", lookups = 0, lookupFails = false, removals = [];
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  if (url.pathname.endsWith("/class/classes")) {
    lookups++;
    if (lookupFails) return Response.json({ Error: { Message: "unavailable" } }, { status: 500 });
    assert.ok(url.searchParams.get("request.startDateTime"), "class lookup needs a date range");
    return Response.json({ Classes: [{ Id: 77, StartDateTime: start }] });
  }
  if (url.pathname.endsWith("/class/removeclientfromclass")) { removals.push(JSON.parse(options.body)); return Response.json({ Class: { Id: 77 } }); }
  if (url.pathname.endsWith("/usertoken/issue")) return Response.json({ AccessToken: "test-staff-token" });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42", Email: "member@example.invalid" } });
  throw new Error(`Unexpected mock request ${url.pathname}`);
};

const chicago = (hours) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago", dateStyle: "short", timeStyle: "medium" })
  .format(new Date(Date.now() + hours * 3_600_000)).replace(" ", "T");

async function unbook(body) {
  removals = []; lookups = 0;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "member@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  const cookie = `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
  const req = Readable.from([JSON.stringify({ classId: 77, ...body })]);
  Object.assign(req, { url: "/api/mindbody/unbook-class", method: "POST", headers: { host: "localhost", origin: "http://localhost", cookie, "content-type": "application/json" }, socket: { remoteAddress: "late-cancel-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}

test("unbook-class tells Mindbody when a cancel is late", async (t) => {
  t.after(() => { globalThis.fetch = realFetch; fs.existsSync = realExists; fs.readFileSync = realRead; syncBuiltinESMExports(); });

  await t.test("off: today's behavior, no extra Mindbody call", async () => {
    start = chicago(3);
    const result = await unbook({ late: true });
    assert.equal(result.status, 200);
    assert.equal(removals[0].LateCancel, false);
    assert.equal(lookups, 0);
  });

  process.env.LATE_CANCEL_MODE = "on";
  await t.test("on: 3 hours before is late once the client saw the warning", async () => {
    start = chicago(3);
    const result = await unbook({ late: true });
    assert.equal(result.body.lateCancel, true);
    assert.equal(removals[0].LateCancel, true);
    assert.equal(lookups, 1);
  });

  await t.test("on: an older page or app that showed no warning is not charged", async () => {
    const result = await unbook({});
    assert.equal(result.status, 200);
    assert.equal(removals[0].LateCancel, false);
  });

  await t.test("on: 20 hours before stays free, whatever the browser claims", async () => {
    start = chicago(20);
    const result = await unbook({ late: true });
    assert.equal(result.body.lateCancel, false);
    assert.equal(removals[0].LateCancel, false);
  });

  await t.test("on: a dialog that promised a free cancel must ask again", async () => {
    start = chicago(11.9);
    const result = await unbook({ late: false });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "LATE_CANCEL_CONFIRM");
    assert.equal(removals.length, 0);
  });

  await t.test("on: if the class time can't be read, the cancel is free", async () => {
    lookupFails = true;
    const result = await unbook({ late: true });
    assert.equal(result.status, 200);
    assert.equal(removals[0].LateCancel, false);
    lookupFails = false;
  });

  await t.test("test mode only touches the named client", async () => {
    start = chicago(3);
    process.env.LATE_CANCEL_MODE = "test:99";
    await unbook({ late: true });
    assert.equal(removals[0].LateCancel, false);
    process.env.LATE_CANCEL_MODE = "test:42";
    await unbook({ late: true });
    assert.equal(removals[0].LateCancel, true);
  });
});
