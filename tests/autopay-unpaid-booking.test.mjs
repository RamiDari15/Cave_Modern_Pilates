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
const { handleApiRequest, autopayUnpaidBookingAllowed, contractRunsThrough } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;

let classStart = "", lastBookingBody = null;
let visits = [], posts = 0, readFailure = false, uncertain = false, capacity = 10;
let services = [{ Id: 10, Name: "10 Class Pack", Remaining: 10, ActiveDate: "2020-01-01", ExpirationDate: "2099-12-31" }];
let contracts = [];
let completeMemberships = [];
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/class/classes")) return Response.json({ Classes: [{ Id: 77, StartDateTime: classStart, MaxCapacity: capacity, TotalBooked: 0, IsAvailable: true }] });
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
  Object.assign(req, { url: path, method, headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "autopay-unpaid-test" } });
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
const PLAN = "Founding Members Unlimited Memberships First 25";

function setup({ autopay = "Active", autopayDate = plus(1), passExpires = today, classDate = plus(2), passName = PLAN, withContract = true } = {}) {
  lastBookingBody = null; visits = []; posts = 0; readFailure = false; uncertain = false; capacity = 10;
  classStart = `${classDate}T10:00:00`;
  services = [{ Id: 20, Name: passName, Remaining: 99987, ActiveDate: plus(-29), ExpirationDate: `${passExpires}T00:00:00` }];
  contracts = withContract ? [{ Id: 5, Name: PLAN, AutopayStatus: autopay, StartDate: "2026-07-05T00:00:00", EndDate: "2099-12-31T00:00:00",
    UpcomingAutopayEvents: autopay ? [{ ScheduleDate: `${autopayDate}T00:00:00`, ChargeAmount: 200 }] : [] }] : [];
  completeMemberships = [];
}

test("autopay members can reserve unpaid only past their current pass", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("autopay member booking after the pass ends, before renewal, books unpaid", async () => {
    setup();
    const result = await request({ classId: 77 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(posts, 1);
    assert.equal(lastBookingBody.RequirePayment, false);
    assert.equal(lastBookingBody.ClientServiceId, undefined);
  });

  await t.test("member without an active autopay keeps the payment requirement", async () => {
    for (const autopay of ["Inactive", "Suspended", ""]) {
      setup({ autopay });
      const result = await request({ classId: 77 });
      // Never booked unpaid: either refused (pass ends before the class) or
      // sent with payment required.
      assert.ok(result.status === 402 ? posts === 0 : lastBookingBody?.RequirePayment === true, `${autopay}: ${JSON.stringify(result.body)}`);
    }
  });

  await t.test("client with a valid pass for the class pays with that pass", async () => {
    setup({ withContract: false, passName: "10 Class Pack", passExpires: "2099-12-31" });
    const result = await request({ classId: 77 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.RequirePayment, true);
    assert.equal(lastBookingBody.ClientServiceId, 20);
  });

  await t.test("autopay member whose current pass covers the class uses the pass", async () => {
    setup({ passExpires: plus(5), autopayDate: plus(5), classDate: plus(2) });
    await request({ classId: 77 });
    assert.equal(lastBookingBody.RequirePayment, true);
    assert.equal(lastBookingBody.ClientServiceId, 20);
  });

  await t.test("ongoing autopay member can book weeks ahead unpaid", async () => {
    setup({ classDate: releasedPlus(20, true) });
    const result = await request({ classId: 77 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.RequirePayment, false);
  });

  await t.test("founding member whose contract term ends on the renewal date can book past it", async () => {
    // Mindbody shows a renewing contract's EndDate as the end of the current
    // term (the 5th), with the renewal autopay on that same day.
    setup({ passExpires: plus(3), autopayDate: plus(3), classDate: releasedPlus(12, true) });
    contracts[0].EndDate = `${plus(3)}T00:00:00`;
    const result = await request({ classId: 77 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(lastBookingBody.RequirePayment, false);
  });

  await t.test("contract that ends before the class cannot book past the pass", async () => {
    setup({ passExpires: plus(3), classDate: releasedPlus(20, true) });
    contracts[0].EndDate = `${plus(5)}T00:00:00`;
    const result = await request({ classId: 77 });
    assert.equal(result.status, 402, JSON.stringify(result.body));
    assert.equal(posts, 0);
  });

  await t.test("class before the next autopay date still requires payment", async () => {
    setup({ passExpires: plus(-1), autopayDate: plus(4), classDate: plus(2) });
    await request({ classId: 77 });
    assert.equal(lastBookingBody?.RequirePayment, true);
  });
});

test("autopayUnpaidBookingAllowed rules", () => {
  const member = { activeMemberships: [{ autopayStatus: "Active", upcomingAutopayDates: ["2026-12-05"] }] };
  assert.equal(autopayUnpaidBookingAllowed(member, "2026-12-06", "2026-12-04"), true);
  assert.equal(autopayUnpaidBookingAllowed(member, "2026-12-05", "2026-12-04"), true);
  assert.equal(autopayUnpaidBookingAllowed(member, "2026-12-11", "2026-12-04"), true);
  assert.equal(autopayUnpaidBookingAllowed(member, "2027-02-12", "2026-12-04"), true);
  assert.equal(autopayUnpaidBookingAllowed({ activeMemberships: [{ autopayStatus: "Active", expirationDate: "2026-12-31", upcomingAutopayDates: ["2026-12-05"] }] }, "2027-01-02", "2026-12-04"), false);
  assert.equal(autopayUnpaidBookingAllowed(member, "2026-12-04", "2026-12-04"), false);
  assert.equal(autopayUnpaidBookingAllowed({ activeMemberships: [{ autopayStatus: "Inactive", upcomingAutopayDates: ["2026-12-05"] }] }, "2026-12-06", "2026-12-04"), false);
  assert.equal(autopayUnpaidBookingAllowed({ activeMemberships: [] }, "2026-12-06", "2026-12-04"), false);
  assert.equal(autopayUnpaidBookingAllowed(null, "2026-12-06", "2026-12-04"), false);
});

test("contractRunsThrough treats a renewing contract as ongoing", () => {
  const renewing = { expirationDate: "2027-01-05", autopayStatus: "Active", upcomingAutopayDates: ["2027-01-05"] };
  assert.equal(contractRunsThrough(renewing, "2027-01-20"), true);
  assert.equal(contractRunsThrough({ ...renewing, upcomingAutopayDates: ["2027-01-06"] }, "2027-02-20"), true);
  // Fixed term: last autopay before the end date, so it ends there.
  assert.equal(contractRunsThrough({ ...renewing, upcomingAutopayDates: ["2026-12-05"] }, "2027-01-20"), false);
  assert.equal(contractRunsThrough({ ...renewing, autopayStatus: "Inactive" }, "2027-01-20"), false);
  assert.equal(contractRunsThrough({ ...renewing, upcomingAutopayDates: [] }, "2027-01-20"), false);
  assert.equal(contractRunsThrough(renewing, "2027-01-05"), true);
  assert.equal(contractRunsThrough({ expirationDate: "" }, "2027-01-20"), true);
});
