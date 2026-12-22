import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { ADVANCED_CLASS_LABEL, advancedClassMessage, isAdvancedClassName } from "../src/advancedClass.js";
// Synthetic studio, client and provider. Never contacts Mindbody or charges.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "advanced-class-test-secret",
  BOOKING_API_KEY: "test-key", BOOKING_SITE_ID: "test-studio", BOOKING_LOCATION_ID: "1",
  BOOKING_STAFF_TOKEN: "test-staff-token", MINDBODY_CONTRACT_PRICES_VERIFIED: "true"
});
const originalExistsSync = fs.existsSync;
const originalReadFileSync = fs.readFileSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : originalReadFileSync(path, ...options);
syncBuiltinESMExports();
const { resetFrontDeskCaches } = await import("../server/frontDesk.mjs");
const { handleApiRequest } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;


// Tomorrow in studio time, so the class is always inside the released schedule.
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 86_400_000));
const classOf = (Id, name, extra = {}) => ({ Id, StartDateTime: `${day}T18:00:00`, EndDateTime: `${day}T19:00:00`,
  ClassDescription: { Name: name }, MaxCapacity: 10, TotalBooked: 0, IsAvailable: true, TotalBookedWaitlist: 0, WaitListSize: 5, Location: { Id: 1 }, ...extra });
const CLASSES = [
  classOf(1, "Cave Power Hour"),
  classOf(2, "Cave Intensified "),
  classOf(3, "Cave Signature"),
  classOf(4, "Cave Power Hour", { TotalBooked: 10 }),
  classOf(5, "Cave Intro")
];
let visits = [], schedule = [], posts = [], historyLookups = 0, historyFails = false;
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) {
    const ids = url.searchParams.get("request.classIds");
    return Response.json({ Classes: ids ? CLASSES.filter((c) => String(c.Id) === ids) : CLASSES });
  }
  if (url.pathname.endsWith("/client/clientvisits")) {
    historyLookups++;
    assert.equal(url.searchParams.get("request.clientId"), "42");
    return historyFails ? Response.json({ Error: { Message: "down" } }, { status: 500 }) : Response.json({ Visits: visits });
  }
  if (url.pathname.endsWith("/client/clientschedule")) return Response.json({ Visits: schedule });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" }, ClientMemberships: [] });
  if (url.pathname.endsWith("/client/clientservices")) return Response.json({ ClientServices: [{ Id: 10, Name: "New Client Drop in", Remaining: 1, ActiveDate: "2020-01-01", ExpirationDate: "2099-12-31" }] });
  if (url.pathname.endsWith("/client/clientcontracts")) return Response.json({ Contracts: [] });
  if (url.pathname.endsWith("/class/addclienttoclass")) {
    posts.push(body);
    return Response.json({ Visit: { Id: 500, ClassId: body.ClassId, VisitStatus: "Booked" } });
  }
  throw new Error(`Unexpected mock request ${url.pathname}`);
};
function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "advanced-class-test@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}
async function request(body, path = "/api/mindbody/book-class") {
  const req = Readable.from([JSON.stringify(body)]);
  Object.assign(req, { url: path, method: "POST", headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "advanced-class-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}
const past = (count, extra = {}) => Array.from({ length: count }, (_, i) => ({ Id: 100 + i, ClassId: 100 + i, StartDateTime: `2026-01-${10 + i}T10:00:00`, ...extra }));
function reset(history = []) { resetFrontDeskCaches(); visits = history; schedule = []; posts = []; historyLookups = 0; historyFails = false; }

test("only Power Hour and Intensified are advanced", () => {
  for (const name of ["Cave Power Hour", "Cave Intensified ", "CAVE POWER  HOUR"]) assert.equal(isAdvancedClassName(name), true, name);
  for (const name of ["Cave Signature", "Cave Intro", "Cave Stretch ", "Ass & Abs", "Yalla move x Cave signature ", "", undefined]) assert.equal(isAdvancedClassName(name), false, String(name));
  assert.equal(ADVANCED_CLASS_LABEL, "Advanced: 10 classes first");
});

test("the message shows the client's progress", () => {
  assert.equal(advancedClassMessage("Cave Power Hour ", 3), "Cave Power Hour is an advanced class. You can book it after 10 Cave classes, and you've taken 3 so far. Try Cave Intro or Cave Signature first.");
  assert.match(advancedClassMessage("Cave Intensified", 0), /you haven't taken one yet/);
});

test("advanced classes need 10 completed classes", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  for (const classId of [1, 2]) await t.test(`a first-timer cannot book class ${classId}`, async () => {
    reset();
    const result = await request({ classId, clientServiceId: 10 });
    assert.equal(result.status, 403, JSON.stringify(result.body));
    assert.equal(result.body.code, "ADVANCED_CLASS_LOCKED");
    assert.match(result.body.message, /haven't taken one yet/);
    assert.equal(posts.length, 0);
  });
  await t.test("9 completed is blocked, 10 is booked", async () => {
    reset(past(9));
    const blocked = await request({ classId: 1 });
    assert.equal(blocked.status, 403);
    assert.match(blocked.body.message, /you've taken 9 so far/);
    assert.equal(posts.length, 0);
    reset(past(10));
    assert.equal((await request({ classId: 1 })).status, 200);
    assert.equal(posts[0].ClassId, 1);
  });
  await t.test("cancelled, missed and upcoming classes do not count", async () => {
    reset([...past(9),
      { Id: 201, ClassId: 201, StartDateTime: "2026-02-01T10:00:00", LateCancelled: true },
      { Id: 202, ClassId: 202, StartDateTime: "2026-02-02T10:00:00", Missed: true },
      { Id: 203, ClassId: 203, StartDateTime: `${day}T06:00:00` }]);
    const result = await request({ classId: 1 });
    assert.equal(result.status, 403);
    assert.match(result.body.message, /you've taken 9 so far/);
  });
  await t.test("the second booking route is blocked with the same code and message", async () => {
    reset(past(3));
    const result = await request({ classId: 1 }, "/api/classes/book");
    assert.equal(result.status, 403, JSON.stringify(result.body));
    assert.equal(result.body.code, "ADVANCED_CLASS_LOCKED");
    assert.match(result.body.message, /you've taken 3 so far/);
    assert.equal(posts.length, 0);
  });
  await t.test("the waitlist follows the same rule", async () => {
    reset(past(3));
    const blocked = await request({ classId: 4 }, "/api/mindbody/join-waitlist");
    assert.equal(blocked.status, 403, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, "ADVANCED_CLASS_LOCKED");
    assert.equal(posts.length, 0);
    reset(past(10));
    assert.equal((await request({ classId: 4 }, "/api/mindbody/join-waitlist")).status, 200);
    assert.equal(posts[0].Waitlist, true);
  });
  await t.test("a first-timer can still book Signature and Intro, with no history lookup", async () => {
    for (const classId of [3, 5]) {
      reset();
      assert.equal((await request({ classId })).status, 200);
      assert.equal(historyLookups, 0);
      assert.equal(posts.length, 1);
    }
  });
  await t.test("someone the front desk already added sees already booked", async () => {
    reset();
    schedule = [{ Id: 900, ClassId: 1, Name: "Cave Power Hour", StartDateTime: `${day}T18:00:00`, VisitStatus: "Booked" }];
    const result = await request({ classId: 1 });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.alreadyBooked, true);
    assert.equal(posts.length, 0);
  });
  await t.test("if the class history cannot be read, nothing is booked", async () => {
    reset(past(20)); historyFails = true;
    const result = await request({ classId: 1 });
    assert.equal(result.status, 503);
    assert.equal(result.body.code, "CLASS_HISTORY_UNAVAILABLE");
    assert.equal(posts.length, 0);
  });
});
