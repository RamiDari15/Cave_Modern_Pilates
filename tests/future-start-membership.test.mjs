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
let clientStatus = "Inactive";
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) return Response.json({ Classes: [{ Id: 77, Name: "Cave Signature", StartDateTime: classStart, MaxCapacity: capacity, TotalBooked: booked, IsAvailable: true, TotalBookedWaitlist: 0, WaitListSize: 5 }] });
  if (url.pathname.endsWith("/client/clientschedule")) {
    if (readFailure) return Response.json({ Error: { Message: "schedule unavailable" } }, { status: 503 });
    return Response.json({ Visits: visits });
  }
  if (url.pathname.endsWith("/class/waitlistentries")) return Response.json({ WaitlistEntries: [] });
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42", Status: clientStatus }, ClientMemberships: completeMemberships });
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
  Object.assign(req, { url: path, method, headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "future-start-test" } });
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

function setup({ start = plus(2), classDate, contract = {}, status = "Inactive" } = {}) {
  lastBookingBody = null; visits = []; posts = 0; readFailure = false; uncertain = false; capacity = 10; booked = 0;
  classStart = `${classDate}T10:00:00`;
  clientStatus = status; services = []; completeMemberships = [];
  contracts = [{ Id: 9, Name: "Unlimited Membership 12 Months", StartDate: `${start}T00:00:00`, EndDate: "2099-12-31T00:00:00", ...contract }];
}

test("a membership that starts later can book from its start date", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("class on or after the start date books (unpaid until it starts), even while Mindbody shows the client Inactive", async () => {
    for (const classDate of [plus(2), releasedPlus(9, true)]) {
      setup({ classDate });
      const result = await request({ classId: 77 });
      assert.equal(result.status, 200, `${classDate}: ${JSON.stringify(result.body)}`);
      assert.equal(lastBookingBody.RequirePayment, false);
      assert.equal(lastBookingBody.ClientServiceId, undefined);
    }
  });

  await t.test("class before the start date is refused with the start date", async () => {
    setup({ classDate: plus(1) });
    const result = await request({ classId: 77 });
    assert.equal(result.status, 402, JSON.stringify(result.body));
    assert.match(result.body.message, /Your membership starts on .*You can book classes from that date/);
    assert.equal(posts, 0);
  });

  await t.test("waitlist follows the same start date", async () => {
    setup({ classDate: plus(1) });
    assert.equal((await request({ classId: 77 }, "/api/mindbody/join-waitlist")).status, 402);
    setup({ classDate: releasedPlus(9, true) });
    booked = 10;
    const ok = await request({ classId: 77 }, "/api/mindbody/join-waitlist");
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(lastBookingBody.Waitlist, true);
  });

  await t.test("a terminated or suspended future membership books nothing", async () => {
    for (const contract of [{ Status: "Terminated" }, { Status: "Suspended" }, { TerminationDate: `${plus(-1)}T00:00:00` }]) {
      setup({ classDate: releasedPlus(9, true), contract });
      const result = await request({ classId: 77 });
      assert.equal(result.status, 402, `${JSON.stringify(contract)}: ${JSON.stringify(result.body)}`);
      assert.equal(posts, 0);
    }
  });

  await t.test("a future membership that ends before the class can't book it", async () => {
    setup({ classDate: releasedPlus(9, true), contract: { EndDate: `${plus(5)}T00:00:00` } });
    const result = await request({ classId: 77 });
    assert.equal(result.status, 402, JSON.stringify(result.body));
  });
});

test("resolveClassPayment with a membership that starts later", () => {
  const info = { activeServices: [], activeMemberships: [], upcomingMemberships: [{ name: "Unlimited", startDate: "2027-01-05", expirationDate: "" }] };
  assert.deepEqual(resolveClassPayment(info, "2027-01-05", null, "2026-12-22"), { clientServiceId: null, unpaidAutopay: true });
  assert.deepEqual(resolveClassPayment(info, "2027-01-20", null, "2026-12-22"), { clientServiceId: null, unpaidAutopay: true });
  assert.throws(() => resolveClassPayment(info, "2027-01-04", null, "2026-12-22"), /starts on Jan 5/);
  // An autopay contract that has not started can't cover earlier classes either.
  const autopay = { activeServices: [], activeMemberships: [{ name: "Unlimited", startDate: "2027-01-05", autopayStatus: "Active", upcomingAutopayDates: ["2027-01-05"] }] };
  assert.throws(() => resolveClassPayment(autopay, "2027-01-04", null, "2026-12-22"), /starts on Jan 5/);
  assert.deepEqual(resolveClassPayment(autopay, "2027-01-06", null, "2026-12-22"), { clientServiceId: null, unpaidAutopay: true });
});
