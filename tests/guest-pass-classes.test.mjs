import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { guestBookingBlockReason, isGuestPassRestrictedClass } from "../src/guestPass.js";

test("guest passes work for Yalla Move x Cave", () => {
  // Exact Mindbody class name of the weekly Wednesday 7:40 PM class.
  assert.equal(isGuestPassRestrictedClass("Yalla move x Cave signature "), false);
  assert.equal(isGuestPassRestrictedClass("Yalla Move x Cave"), false);
});

test("guest passes still work for regular classes", () => {
  for (const name of ["Cave Signature", "Cave Stretch ", "Ass & Abs", "Cave Intro", "", undefined]) {
    assert.equal(isGuestPassRestrictedClass(name), false, String(name));
  }
});

const pass = (overrides = {}) => ({
  monthlyGuestPass: { eligible: true, available: true, status: "available", booking: null, benefitMonth: "2026-12-01", renewsOn: "2027-01-01", ...overrides }
});

test("Book Guest explains why a guest can't be booked", () => {
  assert.equal(guestBookingBlockReason({ eligibility: pass(), className: "Cave Signature", isFull: false }), null);
  assert.equal(guestBookingBlockReason({ eligibility: pass(), className: "Yalla move x Cave signature ", isFull: false }), null);
  assert.match(guestBookingBlockReason({ eligibility: pass(), className: "Cave Signature", isFull: true }), /class is full/);
  assert.match(guestBookingBlockReason({ eligibility: pass(), className: "Cave Intensified ", isFull: false }), /can’t be used for Cave Intensified\./);
  assert.match(guestBookingBlockReason({ eligibility: pass(), className: "Cave Power Hour", isFull: false }), /can’t be used for Cave Power Hour\./);
  assert.match(
    guestBookingBlockReason({ eligibility: pass({ available: false, status: "used", booking: { classId: 1 } }), className: "Cave Signature" }),
    /already used your December guest pass\. Your next one is available Jan 1\./
  );
  assert.match(guestBookingBlockReason({ eligibility: pass({ eligible: false, available: false, status: "ineligible" }) }), /unlimited memberships/);
  assert.match(guestBookingBlockReason({ eligibility: pass({ available: false, status: "reserved" }) }), /still being processed/);
  assert.match(guestBookingBlockReason({ eligibility: pass({ eligible: false, available: false, status: "unavailable" }) }), /couldn’t check/);
  assert.match(guestBookingBlockReason({ eligibility: { hasUsablePricingOption: false } }), /couldn’t check/);
  // An account-level reason wins over a class-level one.
  assert.match(guestBookingBlockReason({ eligibility: pass({ eligible: false, available: false, status: "ineligible" }), isFull: true }), /unlimited memberships/);
});

test("guest passes stay blocked for Cave Intensified, Power Hour and Latin Night", () => {
  assert.equal(isGuestPassRestrictedClass("Cave Intensified "), true);
  assert.equal(isGuestPassRestrictedClass("Cave Power Hour"), true);
  assert.equal(isGuestPassRestrictedClass("Latin Night"), true);
});

// Synthetic member, guest, Mindbody and Supabase. Never contacts a real service or charges anyone.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SUPABASE_|VITE_SUPABASE_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "guest-pass-class-test-secret",
  BOOKING_API_KEY: "test-key", BOOKING_SITE_ID: "test-studio", BOOKING_LOCATION_ID: "1",
  BOOKING_STAFF_TOKEN: "test-staff-token", BOOKING_TEST_MODE: "true",
  SUPABASE_URL: "https://guest-pass-test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-service-role"
});
const originalExistsSync = fs.existsSync;
const originalReadFileSync = fs.readFileSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : originalReadFileSync(path, ...options);
syncBuiltinESMExports();
const { handleApiRequest } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;

let className = "";
let bookings = [];
let rpcCalls = [];
let clientSearchFails = false;
let addClientCalls = 0;
let redemptionRows = [];
let deletes = [];
let removals = [];
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const body = options.body ? JSON.parse(options.body) : {};
  if (url.hostname.endsWith("supabase.co") && url.pathname.endsWith("/guest_pass_redemptions")) {
    if (options.method === "DELETE") { deletes.push(url.searchParams.toString()); return Response.json([{}]); }
    const months = String(url.searchParams.get("benefit_month") || "").replace(/^in\.\(|\)$/g, "").split(",");
    return Response.json(redemptionRows.filter((row) => months.some((m) => m.replace(/^eq\./, "") === row.benefit_month)));
  }
  if (url.hostname.endsWith("supabase.co")) {
    const fn = url.pathname.split("/").pop();
    rpcCalls.push(fn);
    if (fn === "reserve_monthly_guest_pass") return Response.json("reservation-token");
    return Response.json(true);
  }
  const path = url.pathname;
  if (path.endsWith("/class/classes")) {
    // Like Mindbody: without a date range only today's classes come back.
    if (!url.searchParams.get("request.startDateTime")) return Response.json({ Classes: [] });
    return Response.json({ Classes: [{ Id: 6968, ClassDescription: { Name: className }, StartDateTime: "2026-12-23T19:40:00", MaxCapacity: 10, TotalBooked: 4, IsAvailable: true }] });
  }
  if (path.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42" }, ClientMemberships: [{ Id: 20, Name: "Unlimited Membership", Status: "Active", ExpirationDate: "2099-12-31" }] });
  if (path.endsWith("/client/clientcontracts")) return Response.json({ Contracts: [{ Id: 20, Name: "Unlimited Membership - 12 Months", Status: "Active", ExpirationDate: "2099-12-31" }] });
  if (path.endsWith("/client/clientservices")) {
    const clientId = url.searchParams.get("request.clientId");
    if (clientId === "77") return Response.json({ ClientServices: [{ Id: 501, Name: "Guest Pass", Remaining: 1, ExpirationDate: "2099-12-31" }] });
    return Response.json({ ClientServices: [{ Id: 10, Name: "Unlimited Membership", Remaining: 0, ExpirationDate: "2099-12-31" }] });
  }
  if (path.endsWith("/client/clients") && clientSearchFails) return Response.json({ Error: { Message: "temporarily unavailable" } }, { status: 500 });
  if (path.endsWith("/client/addorupdateclient") || path.endsWith("/client/addclient")) { addClientCalls++; return Response.json({ Client: { Id: "88", Email: "guest@example.invalid" } }); }
  if (path.endsWith("/class/removeclientfromclass")) { removals.push(body); return Response.json({ Class: { Id: body.ClassId } }); }
  if (path.endsWith("/client/clients")) return Response.json({ Clients: [{ Id: "77", Email: "guest@example.invalid", FirstName: "Test", LastName: "Guest" }] });
  if (path.endsWith("/client/updateclient")) return Response.json({ Client: { Id: "77" } });
  if (path.endsWith("/class/addclienttoclass")) {
    bookings.push(body);
    return Response.json({ Visit: { Id: 900, ClassId: body.ClassId } });
  }
  if (path.endsWith("/usertoken/issue")) return Response.json({ AccessToken: "test-staff-token" });
  throw new Error(`Unexpected mock request ${path}`);
};

function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "member@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}

async function bookGuest(path = "/api/mindbody/book-guest", body = { classId: 6968, guest: { firstName: "Test", lastName: "Guest", email: "guest@example.invalid", mobilePhone: "3135550100" } }) {
  const req = Readable.from([JSON.stringify(body)]);
  Object.assign(req, { url: path, method: "POST", headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: "guest-pass-class-test" } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}

test("book-guest endpoint with a synthetic Mindbody", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("an unlimited member can book a guest into Yalla Move (future class, no start time sent)", async () => {
    className = "Yalla move x Cave signature "; bookings = []; rpcCalls = [];
    const result = await bookGuest();
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(bookings.length, 1);
    assert.equal(String(bookings[0].ClientId), "77");
    assert.equal(bookings[0].ClassId, 6968);
    assert.equal(bookings[0].Test, true);
    assert.ok(rpcCalls.includes("complete_monthly_guest_pass"), rpcCalls.join(","));
  });

  for (const advanced of ["Cave Intensified ", "Cave Power Hour"]) await t.test(`${advanced.trim()} refuses guest passes before booking anything`, async () => {
    className = advanced; bookings = []; rpcCalls = [];
    const result = await bookGuest();
    assert.equal(result.status, 403, JSON.stringify(result.body));
    assert.match(result.body.message, /specialty class/);
    assert.equal(bookings.length, 0);
    assert.ok(!rpcCalls.includes("reserve_monthly_guest_pass"));
  });

  await t.test("a failed guest lookup stops instead of creating a duplicate profile", async () => {
    className = "Cave Signature"; bookings = []; rpcCalls = []; addClientCalls = 0; clientSearchFails = true;
    const result = await bookGuest();
    clientSearchFails = false;
    assert.equal(result.status, 503, JSON.stringify(result.body));
    assert.match(result.body.message, /couldn’t look up your guest/);
    assert.equal(addClientCalls, 0);
    assert.equal(bookings.length, 0);
    assert.ok(!rpcCalls.includes("reserve_monthly_guest_pass"));
  });

  await t.test("last month's guest can still be cancelled after the month changes", async () => {
    const now = new Date();
    const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit", year: "numeric", month: "2-digit" }).format(now) + "-01";
    const [y, m] = thisMonth.split("-").map(Number);
    const lastMonth = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-01`;
    redemptionRows = [{ member_client_id: "42", benefit_month: lastMonth, status: "booked", guest_client_id: "77", class_id: 6968, booked_at: "2026-12-28T12:00:00Z" }];
    deletes = []; removals = [];
    const result = await bookGuest("/api/mindbody/unbook-guest", { classId: 6968 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(removals.length, 1);
    assert.equal(String(removals[0].ClientId), "77");
    assert.equal(removals[0].Test, true);
    assert.equal(deletes.length, 1);
    assert.match(deletes[0], new RegExp(`benefit_month=eq.${lastMonth}`));
    redemptionRows = [];
  });
});
