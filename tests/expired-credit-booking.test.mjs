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
const { handleApiRequest, resolveClassPayment, serviceCoversClassDate } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;

let classStart = "", lastBookingBody = null;
let visits = [], posts = 0, readFailure = false, uncertain = false, capacity = 10, booked = 0;
let services = [{ Id: 10, Name: "10 Class Pack", Remaining: 10, ActiveDate: "2020-01-01", ExpirationDate: "2099-12-31" }];
let contracts = [];
let completeMemberships = [];
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) return Response.json({ Classes: [{ Id: 77, Name: "Cave Signature", StartDateTime: classStart, MaxCapacity: capacity, TotalBooked: booked, IsAvailable: true, TotalBookedWaitlist: 0, WaitListSize: 5 }] });
  if (url.pathname.endsWith("/client/clientschedule")) {
    if (readFailure) return Response.json({ Error: { Message: "schedule unavailable" } }, { status: 503 });
    return Response.json({ Visits: visits });
  }
  if (url.pathname.endsWith("/class/waitlistentries")) return Response.json({ WaitlistEntries: [] });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" }, ClientMemberships: completeMemberships });
  if (url.pathname.endsWith("/client/clientservices")) return Response.json({ ClientServices: services });
  if (url.pathname.endsWith("/client/clientcontracts")) return Response.json({ Contracts: contracts });
  if (url.pathname.endsWith("/class/addclienttoclass")) {
    posts++;
    lastBookingBody = body;
    await new Promise(resolve => setTimeout(resolve, 30));
    const visit = { Id: 100, ClassId: body.ClassId, VisitStatus: "Booked" };
    visits.push(visit);
    if (uncertain) throw new Error("response lost after reservation was created");
    return Response.json({ Visit: visit });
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
  Object.assign(req, { url: path, method, headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "expired-credit-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}




const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const plus = (days) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

// Latest class date the schedule has released (members from the 18th, everyone
// from the 20th, for next month), so tests never hit SCHEDULE_NOT_RELEASED.
const lastReleased = (member) => {
  const [y, m, d] = today.split("-").map(Number);
  const months = d >= (member ? 18 : 20) ? 2 : 1;
  return new Date(Date.UTC(y, m - 1 + months, 0)).toISOString().slice(0, 10);
};
const releasedPlus = (days, member) => { const want = plus(days), last = lastReleased(member); return want < last ? want : last; };

function setup({ classDate = releasedPlus(10, false), list = [] } = {}) {
  lastBookingBody = null; visits = []; posts = 0; readFailure = false; uncertain = false; capacity = 10; booked = 0;
  classStart = `${classDate}T10:00:00`;
  services = list; contracts = []; completeMemberships = [];
}
const pack = (id, expires, extra = {}) => ({ Id: id, Name: "5 Class Pack", Remaining: 3, ActiveDate: `${plus(-20)}T00:00:00`, ExpirationDate: `${expires}T00:00:00`, ...extra });

test("credits must cover the class date, not just today", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("pack that ends before the class is refused with no booking sent", async () => {
    setup({ classDate: releasedPlus(10, false), list: [pack(10, plus(3))] });
    const result = await request({ classId: 77, clientServiceId: 10 });
    assert.equal(result.status, 402, JSON.stringify(result.body));
    assert.equal(posts, 0);
    assert.match(result.body.message, /end on .*before this class/);
  });

  await t.test("pack that covers the class books with that pack", async () => {
    setup({ classDate: plus(3), list: [pack(10, plus(10))] });
    const result = await request({ classId: 77, clientServiceId: 10 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.RequirePayment, true);
    assert.equal(lastBookingBody.ClientServiceId, 10);
  });

  await t.test("class on the pack's last day is allowed", async () => {
    setup({ classDate: plus(5), list: [pack(10, plus(5))] });
    const result = await request({ classId: 77 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.ClientServiceId, 10);
  });

  await t.test("browser-picked pack that ends first is swapped for one that covers the class", async () => {
    setup({ classDate: releasedPlus(10, false), list: [pack(10, plus(3)), pack(11, plus(40))] });
    const result = await request({ classId: 77, clientServiceId: 10 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.ClientServiceId, 11);
  });

  await t.test("a monthly guest pass never pays for the member's own class", async () => {
    setup({ classDate: releasedPlus(10, false), list: [pack(10, plus(3)), pack(12, plus(40), { Name: "Monthly Guest Pass" })] });
    const result = await request({ classId: 77, clientServiceId: 12 });
    assert.equal(result.status, 402, JSON.stringify(result.body));
    assert.equal(posts, 0);
  });

  await t.test("waitlist for a class after the pack ends is refused", async () => {
    setup({ classDate: releasedPlus(10, false), list: [pack(10, plus(3))] });
    const result = await request({ classId: 77 }, "/api/mindbody/join-waitlist");
    assert.equal(result.status, 402, JSON.stringify(result.body));
    assert.equal(posts, 0);
  });

  await t.test("waitlist for a class the pack covers still works", async () => {
    setup({ classDate: plus(3), list: [pack(10, plus(10))] });
    booked = 10;
    const result = await request({ classId: 77 }, "/api/mindbody/join-waitlist");
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.Waitlist, true);
  });
});

test("resolveClassPayment and serviceCoversClassDate rules", () => {
  const svc = (id, activeDate, expirationDate, name = "10 Class Pack") => ({ id, name, activeDate, expirationDate });
  assert.equal(serviceCoversClassDate(svc(1, "2026-12-01", "2026-12-20"), "2026-12-20"), true);
  assert.equal(serviceCoversClassDate(svc(1, "2026-12-01", "2026-12-20T00:00:00"), "2026-12-21"), false);
  assert.equal(serviceCoversClassDate(svc(1, "2026-12-25", "2027-01-20"), "2026-12-21"), false);
  assert.equal(serviceCoversClassDate(svc(1, "", ""), "2026-12-21"), true);
  assert.equal(serviceCoversClassDate(svc(1, "", "", "Guest Pass"), "2026-12-21"), false);
  const info = { activeServices: [svc(1, "2026-12-01", "2026-12-20"), svc(2, "2026-12-01", "2027-02-01")], activeMemberships: [] };
  assert.deepEqual(resolveClassPayment(info, "2026-12-22", 1, "2026-12-18"), { clientServiceId: 2, unpaidAutopay: false });
  assert.deepEqual(resolveClassPayment(info, "2026-12-19", 1, "2026-12-18"), { clientServiceId: 1, unpaidAutopay: false });
  assert.throws(() => resolveClassPayment({ activeServices: [svc(1, "2026-12-01", "2026-12-20")], activeMemberships: [] }, "2026-12-22", 1, "2026-12-18"),
    (err) => err.status === 402 || err.statusCode === 402 || /before this class/.test(err.message));
  const autopay = { activeServices: [svc(1, "2026-11-05", "2026-12-18")], activeMemberships: [{ autopayStatus: "Active", upcomingAutopayDates: ["2026-12-19"] }] };
  assert.deepEqual(resolveClassPayment(autopay, "2026-12-20", 1, "2026-12-18"), { clientServiceId: null, unpaidAutopay: true });
  assert.deepEqual(resolveClassPayment(autopay, "2027-01-30", 1, "2026-12-18"), { clientServiceId: null, unpaidAutopay: true });
  const ending = { activeServices: [svc(1, "2026-11-05", "2026-12-18")], activeMemberships: [{ autopayStatus: "Active", expirationDate: "2026-12-25", upcomingAutopayDates: ["2026-12-19"] }] };
  assert.throws(() => resolveClassPayment(ending, "2026-12-30", 1, "2026-12-18"), /credits end on Dec 18, before this class/);
});
