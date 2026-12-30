import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test, { mock } from "node:test";
import { findSameDayConflict, isStretchClassName, sameDayConflictMessage } from "../src/bookingGuard.js";
// Synthetic studio, client and provider. Never contacts Mindbody or charges.
// Fixed clock: waitlists close before class, so the mock classes must be upcoming.
mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-10T18:00:00Z") });
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "one-class-per-day-test-secret",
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

const month = new Date().toISOString().slice(0, 7);
const day = `${month}-28`;
const classOf = (Id, name, time, extra = {}) => ({ Id, StartDateTime: `${day}T${time}:00`, EndDateTime: `${day}T${time}:50`,
  ClassDescription: { Name: name }, MaxCapacity: 10, TotalBooked: 0, IsAvailable: true, TotalBookedWaitlist: 0, WaitListSize: 5, Location: { Id: 1 }, ...extra });
const CLASSES = [
  classOf(1, "Cave Signature", "06:00"),
  classOf(2, "Cave Signature", "10:00"),
  classOf(3, "Cave Stretch ", "19:35"),
  classOf(4, "Cave Power Hour", "18:00", { TotalBooked: 10 })
];
let visits = [], posts = 0, lastBody = null, classLookups = 0, allClassReads = 0;
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) {
    const ids = url.searchParams.get("request.classIds");
    allClassReads++;
    if (!ids) classLookups++;
    const from = url.searchParams.get("request.startDateTime");
    if (!ids && from && from !== day) return Response.json({ Classes: [] });
    return Response.json({ Classes: ids ? CLASSES.filter((c) => String(c.Id) === ids) : CLASSES });
  }
  if (url.pathname.endsWith("/client/clientschedule")) return Response.json({ Visits: visits });
  // Enough finished classes that the advanced-class rule never applies here.
  if (url.pathname.endsWith("/client/clientvisits")) return Response.json({ Visits: Array.from({ length: 10 }, (_, i) => ({ Id: 100 + i, ClassId: 100 + i, StartDateTime: `2026-01-${10 + i}T10:00:00` })) });
  if (url.pathname.endsWith("/class/waitlistentries")) return Response.json({ WaitlistEntries: [] });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" }, ClientMemberships: [] });
  if (url.pathname.endsWith("/client/clientservices")) return Response.json({ ClientServices: [{ Id: 10, Name: "10 Class Pack", Remaining: 10, ActiveDate: "2020-01-01", ExpirationDate: "2099-12-31" }] });
  if (url.pathname.endsWith("/client/clientcontracts")) return Response.json({ Contracts: [] });
  if (url.pathname.endsWith("/class/addclienttoclass")) {
    posts++; lastBody = body;
    return Response.json({ Visit: { Id: 500 + posts, ClassId: body.ClassId, VisitStatus: "Booked" } });
  }
  throw new Error(`Unexpected mock request ${url.pathname}`);
};
function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "day-rule-test@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}
async function request(body, path = "/api/mindbody/book-class") {
  const req = Readable.from([JSON.stringify(body)]);
  Object.assign(req, { url: path, method: "POST", headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "one-class-per-day-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}
const booked = (ClassId, Name, time, extra = {}) => ({ Id: 900 + ClassId, ClassId, Name, StartDateTime: `${day}T${time}:00`, VisitStatus: "Booked", ...extra });
function reset(v = []) { visits = v; posts = 0; lastBody = null; classLookups = 0; allClassReads = 0; }

test("rule helpers: Stretch is exempt, cancelled and waitlisted visits do not count", () => {
  assert.equal(isStretchClassName("Cave Stretch "), true);
  assert.equal(isStretchClassName("Cave Signature"), false);
  const sig = booked(1, "Cave Signature", "06:00");
  assert.equal(findSameDayConflict([sig], { classId: 2, className: "Cave Signature" }), sig);
  assert.equal(findSameDayConflict([sig], { classId: 3, className: "Cave Stretch" }), null);
  assert.equal(findSameDayConflict([booked(3, "Cave Stretch", "19:35")], { classId: 2, className: "Cave Signature" }), null);
  assert.equal(findSameDayConflict([sig], { classId: 1, className: "Cave Signature" }), null);
  for (const extra of [{ VisitStatus: "Cancelled" }, { LateCancelled: true }, { VisitStatus: "Waitlisted" }, { WaitlistEntryId: 7 }]) {
    assert.equal(findSameDayConflict([{ ...sig, ...extra }], { classId: 2, className: "Cave Signature" }), null, JSON.stringify(extra));
  }
  const unnamed = { Id: 5, ClassId: 1, VisitStatus: "Booked" };
  assert.equal(findSameDayConflict([unnamed], { classId: 2, className: "Cave Signature" }), unnamed);
  assert.equal(findSameDayConflict([unnamed], { classId: 2, className: "Cave Signature", classNameById: new Map([[1, "Cave Stretch"]]) }), null);
  assert.match(sameDayConflictMessage(sig), /Cave Signature at 6:00 AM/);
});

test("booking endpoint enforces one class per day except Stretch", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("second non-Stretch class the same day is blocked with no booking", async () => {
    reset([booked(1, "Cave Signature", "06:00")]);
    const result = await request({ classId: 2 });
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.equal(result.body.code, "ONE_CLASS_PER_DAY");
    assert.match(result.body.message, /Cave Signature at 6:00 AM/);
    assert.equal(posts, 0);
  });
  await t.test("the other /api/classes/book route is blocked the same way", async () => {
    reset([booked(1, "Cave Signature", "06:00")]);
    const result = await request({ classId: 2 }, "/api/classes/book");
    assert.notEqual(result.status, 200, JSON.stringify(result.body));
    assert.equal(posts, 0);
  });
  await t.test("Stretch can be added on a day with another class", async () => {
    reset([booked(1, "Cave Signature", "06:00")]);
    const result = await request({ classId: 3 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBody.ClassId, 3);
  });
  await t.test("a class can be added on a day that only has Stretch", async () => {
    reset([booked(3, "Cave Stretch", "19:35")]);
    assert.equal((await request({ classId: 2 })).status, 200);
    assert.equal(posts, 1);
  });
  await t.test("a cancelled class that day does not block", async () => {
    reset([booked(1, "Cave Signature", "06:00", { VisitStatus: "Cancelled" })]);
    assert.equal((await request({ classId: 2 })).status, 200);
  });
  await t.test("unnamed visits are named from that day's classes", async () => {
    reset([{ Id: 9, ClassId: 3, VisitStatus: "Booked", StartDateTime: `${day}T19:35:00` }]);
    assert.equal((await request({ classId: 2 })).status, 200);
    assert.equal(classLookups, 1);
    reset([{ Id: 9, ClassId: 1, VisitStatus: "Booked", StartDateTime: `${day}T06:00:00` }]);
    const blocked = await request({ classId: 2 });
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message, /Cave Signature at 6:00 AM/);
    assert.equal(posts, 0);
  });
  await t.test("with the schedule's start time, one class read finds the class and names the day", async () => {
    reset([{ Id: 9, ClassId: 1, VisitStatus: "Booked", StartDateTime: `${day}T06:00:00` }]);
    const blocked = await request({ classId: 2, startDateTime: `${day}T10:00:00` });
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message, /Cave Signature at 6:00 AM/);
    assert.equal(allClassReads, 1);
    reset([]);
    assert.equal((await request({ classId: 2, startDateTime: `${day}T10:00:00` })).status, 200);
    assert.equal(allClassReads, 1);
    assert.equal(posts, 1);
  });
  await t.test("a wrong start date falls back to the class ID", async () => {
    reset([]);
    assert.equal((await request({ classId: 2, startDateTime: "2020-01-01T10:00:00" })).status, 200);
    assert.equal(allClassReads, 2);
  });
  await t.test("rebooking the same class still returns already booked", async () => {
    reset([booked(1, "Cave Signature", "06:00")]);
    const result = await request({ classId: 1 });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.alreadyBooked, true);
    assert.equal(posts, 0);
  });
  await t.test("joining a waitlist on a day with a class is blocked", async () => {
    reset([booked(1, "Cave Signature", "06:00")]);
    const result = await request({ classId: 4 }, "/api/mindbody/join-waitlist");
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.equal(result.body.code, "ONE_CLASS_PER_DAY");
    assert.equal(posts, 0);
  });
  await t.test("joining a waitlist on a day with only Stretch is allowed", async () => {
    reset([booked(3, "Cave Stretch", "19:35")]);
    const result = await request({ classId: 4 }, "/api/mindbody/join-waitlist");
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBody.Waitlist, true);
  });
});
