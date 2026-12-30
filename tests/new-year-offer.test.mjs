import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test, { after, beforeEach } from "node:test";
import { supportedMembershipQuote } from "../server/contract-catalog.mjs";
import { NEW_YEAR_WINDOW, hasNewYearOffer, isNewYearOfferActive } from "../src/promotionWindows.js";

// Synthetic client, contracts and provider. Never contacts Mindbody or charges.
for (const key of Object.keys(process.env)) if (/^(BOOKING_|MINDBODY_|META_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "new-year-test-secret", BOOKING_API_KEY: "test-key", BOOKING_SITE_ID: "test-studio",
  BOOKING_LOCATION_ID: "1", BOOKING_STAFF_TOKEN: "test-staff-token", MINDBODY_CONTRACT_PRICES_VERIFIED: "true"
});
const originalExistsSync = fs.existsSync;
const originalReadFileSync = fs.readFileSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : originalReadFileSync(path, ...options);
syncBuiltinESMExports();
const originalFetch = globalThis.fetch;
const originalNow = Date.now;

const PLANS = [[101, "4 Class Membership-3 Month Contract", 3, 119, 89.25], [103, "4 Class Membership-12 Month Contract", 12, 109, 81.75],
  [121, "8 Class Membership - 3 Month Contract", 3, 199, 149.25], [106, "8 Class Membership-12  Month Contract", 12, 189, 141.75],
  [113, "Unlimited Members- 3 Month Contract", 3, 279, 209.25], [115, "Unlimited Members- 12 Month Contract", 12, 259, 194.25]];
const regular = ([Id, Name, months, monthly]) => ({
  Id, Name, SoldOnline: true, AgreementTerms: "Exact test terms.", AutopayEnabled: true, AutopayTriggerType: "OnSetSchedule",
  AutopaySchedule: { FrequencyType: "SetNumberOfAutopays", FrequencyValue: 1, FrequencyTimeUnit: "Monthly" },
  NumberOfAutopays: months, ActionUponCompletionOfAutopays: "ContractAutomaticallyRenews", ClientsChargedOn: "OnSaleDate",
  FirstPaymentAmountTotal: monthly, RecurringPaymentAmountTotal: monthly, TotalContractAmountTotal: monthly * months,
  DepositAmount: 0, DiscountAmount: 0, FirstAutopayFree: false, LastAutopayFree: false,
  NumberOfPromoAutopays: null, PromoPaymentAmountSubtotal: null, PromoPaymentAmountTax: null, PromoPaymentAmountTotal: null
});
const discounted = (plan) => ({ ...regular(plan), FirstPaymentAmountTotal: plan[4], TotalContractAmountTotal: plan[4] + plan[3] * (plan[2] - 1) });
const OPTIONS = { firstMonthPercentOff: 25 };
const JAN_10 = Date.parse("2027-01-10T12:00:00-06:00");

let calls, promoShape, clientContracts, contractsFail, clientStatus;
beforeEach(() => { calls = []; promoShape = discounted; clientContracts = []; contractsFail = false; clientStatus = undefined; Date.now = () => JAN_10; });
after(() => { Date.now = originalNow; globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const query = Object.fromEntries(url.searchParams);
  calls.push({ path: url.pathname, method: options.method || "GET", query, body: options.body ? JSON.parse(options.body) : null });
  if (url.pathname.endsWith("/sale/services")) return Response.json({ Services: [] });
  if (url.pathname.endsWith("/sale/contracts")) {
    const plans = PLANS.filter(([id]) => !query["request.contractIds"] || query["request.contractIds"] === String(id));
    if (!query["request.promoCode"]) return Response.json({ Contracts: plans.map(regular) });
    if (!promoShape) return Response.json({ Error: { Message: "Invalid promotion code" } }, { status: 400 });
    return Response.json({ Contracts: plans.map(promoShape) });
  }
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42", Active: true, Status: clientStatus } });
  if (url.pathname.endsWith("/client/clientservices")) return Response.json({ ClientServices: [] });
  if (url.pathname.endsWith("/client/clientcontracts")) return contractsFail ? Response.json({}, { status: 503 }) : Response.json({ Contracts: clientContracts });
  if (url.pathname.endsWith("/sale/purchasecontract")) return Response.json({ ContractId: 101, TestFixture: true });
  throw new Error(`Unexpected mocked call ${url.pathname}`);
};
const { handleApiRequest } = await import("../server/api.mjs");

function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "ny@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}
let ip = 0;
async function request(path, body) {
  const req = Readable.from(body ? [JSON.stringify(body)] : []);
  Object.assign(req, { url: path, method: body ? "POST" : "GET", headers: { host: "localhost", origin: "http://localhost", cookie: cookie(), "content-type": "application/json" }, socket: { remoteAddress: `new-year-${ip++}` } });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, headers, body: JSON.parse(output) };
}
const buy = (overrides = {}, plan = PLANS[0]) => request("/api/pricing/contracts/purchase", {
  checkoutVersion: 2, contractId: String(plan[0]), quote: supportedMembershipQuote(discounted(plan), OPTIONS), promoCode: "NEWYEAR25",
  acceptTerms: true, acceptWaiver: true, storedCardLastFour: "1234", ...overrides });
const purchases = () => calls.filter((call) => call.path.endsWith("/purchasecontract"));

test("the offer covers January 1 through January 31, studio time", () => {
  assert.equal(isNewYearOfferActive(NEW_YEAR_WINDOW.startsAt - 1), false);
  assert.equal(isNewYearOfferActive(Date.parse("2027-01-01T00:00:00-06:00")), true);
  assert.equal(isNewYearOfferActive(Date.parse("2027-01-31T23:59:59-06:00")), true);
  assert.equal(isNewYearOfferActive(Date.parse("2027-02-01T00:00:00-06:00")), false);
  assert.equal(hasNewYearOffer({ kind: "contract", promotion: { code: "NEWYEAR25" } }, NEW_YEAR_WINDOW.endsAt), false);
});

test("only an exact 25% off month one is accepted, for all six memberships", () => {
  for (const plan of PLANS) {
    const [, , months, monthly, first] = plan;
    const deal = discounted(plan);
    const quote = supportedMembershipQuote(deal, OPTIONS);
    assert.equal(quote.firstPaymentAmountTotal, first);
    assert.equal(quote.recurringPaymentAmountTotal, monthly);
    assert.equal(quote.totalContractAmountTotal, first + monthly * (months - 1));
    assert.ok(supportedMembershipQuote({ ...deal, FirstPaymentAmountTotal: monthly, DiscountAmount: monthly - first }, OPTIONS), "gross first payment shape");
    assert.ok(supportedMembershipQuote({ ...deal, NumberOfPromoAutopays: 1, PromoPaymentAmountTotal: first }, OPTIONS), "one promo autopay shape");
    for (const change of [
      { TotalContractAmountTotal: first * months }, { TotalContractAmountTotal: monthly * months }, { FirstPaymentAmountTotal: monthly },
      { FirstPaymentAmountTotal: first - 1 }, { NumberOfPromoAutopays: 2, PromoPaymentAmountTotal: first }, { NumberOfPromoAutopays: "bad" },
      { DepositAmount: 10 }, { FirstAutopayFree: true }, { DiscountAmount: 5 }, { Name: "Black Friday membership" }
    ]) assert.equal(supportedMembershipQuote({ ...deal, ...change }, OPTIONS), null, JSON.stringify(change));
    assert.equal(supportedMembershipQuote(regular(plan), OPTIONS), null);
    assert.equal(supportedMembershipQuote(deal), null, "a discounted schedule is not a regular one");
  }
});

test("a new member is charged with the promo code applied once", async () => {
  for (const plan of PLANS) {
    calls = [];
    const result = await buy({}, plan);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(purchases().length, 1);
    assert.equal(purchases()[0].body.PromotionCode, "NEWYEAR25");
    assert.equal(purchases()[0].body.ContractId, plan[0]);
  }
});

test("the app gets the discount from the quote alone, without sending a code", async () => {
  const result = await buy({ promoCode: undefined });
  assert.equal(result.status, 200);
  assert.equal(purchases()[0].body.PromotionCode, "NEWYEAR25");
});

test("current and upcoming members can't use it, but can still buy at the regular price", async () => {
  for (const contract of [{ Id: 9, ContractName: "8 Class Membership - 3 Month Contract", StartDate: "2026-12-01", EndDate: "2027-03-01" },
    { Id: 9, ContractName: "8 Class Membership - 3 Month Contract", StartDate: "2027-01-20", EndDate: "2027-04-20" }]) {
    calls = []; clientContracts = [contract];
    for (const overrides of [{}, { promoCode: undefined }]) {
      const refused = await buy(overrides);
      assert.equal(refused.status, 409);
      assert.equal(refused.body.code, "MEMBERSHIP_PROMO_NEW_MEMBERS_ONLY");
    }
    assert.equal(purchases().length, 0);
    const full = await buy({ promoCode: undefined, quote: supportedMembershipQuote(regular(PLANS[0])) });
    assert.equal(full.status, 200, JSON.stringify(full.body));
    assert.equal(purchases()[0].body.PromotionCode, undefined);
  }
});

test("a paused member can't use it, whether the pause is on the client or the contract", async () => {
  const contract = { Id: 9, ContractName: "8 Class Membership - 3 Month Contract", StartDate: "2026-12-01", EndDate: "2027-03-01" };
  for (const [status, contracts] of [["Suspended", [contract]], ["Active", [{ ...contract, Status: "Suspended" }]]]) {
    clientStatus = status; clientContracts = contracts;
    assert.equal((await buy()).body.code, "MEMBERSHIP_PROMO_NEW_MEMBERS_ONLY");
  }
  assert.equal(purchases().length, 0);
});

test("a purchase on the last evening starts January 31, not February 1", async () => {
  Date.now = () => Date.parse("2027-01-31T21:00:00-06:00");
  const RealDate = globalThis.Date;
  globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [RealDate.now()])); } };
  try { assert.equal((await buy()).status, 200); } finally { globalThis.Date = RealDate; }
  assert.equal(purchases()[0].body.StartDate, "2027-01-31");
});

test("a past member qualifies", async () => {
  clientContracts = [{ Id: 9, ContractName: "8 Class Membership - 3 Month Contract", StartDate: "2026-06-01", EndDate: "2026-09-01", TerminationDate: "2026-09-01" }];
  assert.equal((await buy()).status, 200);
  assert.equal(purchases()[0].body.PromotionCode, "NEWYEAR25");
});

test("nothing is charged when the discount or membership status can't be confirmed", async () => {
  promoShape = null;
  assert.equal((await buy()).body.code, "MEMBERSHIP_PROMO_UNAVAILABLE");
  promoShape = (plan) => ({ ...regular(plan), FirstPaymentAmountTotal: plan[4], TotalContractAmountTotal: plan[4] * plan[2] });
  assert.equal((await buy()).status, 409);
  promoShape = discounted; contractsFail = true;
  assert.equal((await buy()).status, 409);
  assert.equal(purchases().length, 0);
});

test("the code is refused before January 1, after January 31 and on Black Friday contracts", async () => {
  for (const time of ["2026-12-31T23:59:00-06:00", "2027-02-01T00:00:00-06:00"]) {
    Date.now = () => Date.parse(time);
    assert.equal((await buy()).status, 400);
    assert.equal((await buy({ promoCode: undefined })).status, 409, "a stale discounted quote is refused too");
  }
  Date.now = () => JAN_10;
  assert.equal((await buy({ contractId: "120" })).status, 400);
  assert.equal(purchases().length, 0);
});

test("the catalog shows the offer only once Mindbody confirms it, rechecking every 10 minutes", async () => {
  promoShape = null;
  const before = await request("/api/pricing/catalog");
  assert.equal(before.body.catalog.memberships.length, 6);
  assert.ok(before.body.catalog.memberships.every((item) => !item.promotion && item.firstPaymentAmountTotal === item.recurringPaymentAmountTotal));
  assert.match(before.headers.get("cache-control"), /s-maxage=600\b/);
  promoShape = discounted;
  Date.now = () => JAN_10 + 601_000;
  const live = await request("/api/pricing/catalog");
  for (const [id, , , monthly, first] of PLANS) {
    const item = live.body.catalog.memberships.find((entry) => entry.id === String(id));
    assert.equal(item.promotion.code, "NEWYEAR25");
    assert.equal(item.firstPaymentAmountTotal, first);
    assert.equal(item.price, `$${monthly}.00`);
  }
  Date.now = () => Date.parse("2027-02-01T00:00:01-06:00");
  const ended = await request("/api/pricing/catalog");
  assert.ok(ended.body.catalog.memberships.every((item) => !item.promotion));
});
