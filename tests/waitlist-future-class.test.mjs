import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
// Synthetic identity, contracts and provider. Never contact Mindbody or charge.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "membership-checkout-test-secret",
  BOOKING_API_KEY: "test-key", BOOKING_SITE_ID: "test-studio", BOOKING_LOCATION_ID: "1",
  BOOKING_STAFF_TOKEN: "test-staff-token", MINDBODY_CONTRACT_PRICES_VERIFIED: "true"
});
const originalExistsSync = fs.existsSync;
const originalReadFileSync = fs.readFileSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : originalReadFileSync(path, ...options);
syncBuiltinESMExports();
const { handleApiRequest } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;


// Mimic Mindbody: /class/classes searches only today's date unless a range is sent.
const classDate = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
let classLookups = [], posts = 0;
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) {
    const today = new Date().toISOString().slice(0, 10);
    const from = url.searchParams.get("request.startDateTime") || today;
    const to = url.searchParams.get("request.endDateTime") || from;
    classLookups.push({ from, to });
    const inRange = from.slice(0, 10) <= classDate && classDate <= to.slice(0, 10);
    return Response.json({ Classes: inRange ? [{ Id: 88, StartDateTime: `${classDate}T09:00:00`, MaxCapacity: 10, TotalBooked: 10, TotalBookedWaitlist: 1, WaitListSize: 5, IsAvailable: true }] : [] });
  }
  if (url.pathname.endsWith("/client/clientschedule")) return Response.json({ Visits: [] });
  if (url.pathname.endsWith("/class/waitlistentries")) return Response.json({ WaitlistEntries: [] });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" }, ClientMemberships: [] });
  if (url.pathname.endsWith("/client/clientservices")) return Response.json({ ClientServices: [{ Id: 10, Name: "10 Class Pack", Remaining: 10, ActiveDate: "2020-01-01", ExpirationDate: "2099-12-31" }] });
  if (url.pathname.endsWith("/client/clientcontracts")) return Response.json({ Contracts: [] });
  if (url.pathname.endsWith("/class/addclienttoclass")) {
    posts++;
    assert.equal(body.Waitlist, true);
    assert.equal(body.ClassId, 88);
    return Response.json({ Visit: { Id: 101, ClassId: body.ClassId } });
  }
  throw new Error(`Unexpected mock request ${url.pathname}`);
};
function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "checkout-test@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}

async function request(body, path = "/api/mindbody/book-class", method = "POST") {
  const req = Readable.from(body == null ? [] : [JSON.stringify(body)]);
  Object.assign(req, { url: path, method, headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "membership-checkout-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}



test("waitlist finds a full class on a later date, not only today's classes", async t => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });
  const result = await request({ classId: 88 }, "/api/mindbody/join-waitlist");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(posts, 1);
  assert.ok(classLookups.length >= 1);
  const { from, to } = classLookups[0];
  assert.ok(from <= classDate && classDate <= to, `lookup range ${from}..${to} must include ${classDate}`);
});
