import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { sameAmount, splitAccountCredit } from "../src/accountCredit.js";

// Synthetic client and provider. Never contact Mindbody or charge.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|META_|SESSION_SECRET$|PUBLIC_BASE_URL$|SITE_URL$|VITE_SITE_URL$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NODE_ENV: "test", SESSION_SECRET: "account-credit-test-secret",
  BOOKING_API_KEY: "test-key", BOOKING_SITE_ID: "test-studio", BOOKING_LOCATION_ID: "1", BOOKING_STAFF_TOKEN: "test-staff-token"
});
const originalExistsSync = fs.existsSync;
const originalReadFileSync = fs.readFileSync;
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
fs.readFileSync = (path, ...options) => isEnvFile(path) ? "" : originalReadFileSync(path, ...options);
syncBuiltinESMExports();
const { handleApiRequest } = await import("../server/api.mjs");
const originalFetch = globalThis.fetch;

let total, balances, balanceCalls, sales, decline, quoteDown, balanceDown;
function reset() {
  total = 139; balances = [{ Id: "42", AccountBalance: 100 }];
  balanceCalls = []; sales = []; decline = false; quoteDown = false; balanceDown = false;
}
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const body = options.body ? JSON.parse(options.body) : {};
  if (url.pathname.endsWith("/client/clientcompleteinfo")) return Response.json({ Client: { Id: "42", Active: true } });
  if (url.pathname.endsWith("/client/clientaccountbalances")) {
    balanceCalls.push(url.searchParams.getAll("request.clientIds"));
    if (balanceDown) return Response.json({ Error: { Message: "Synthetic outage" } }, { status: 500 });
    return Response.json({ Clients: balances });
  }
  if (url.pathname.endsWith("/sale/checkoutshoppingcart")) {
    if (body.Test) {
      if (quoteDown) return Response.json({ Error: { Message: "Synthetic outage" } }, { status: 500 });
      return Response.json({ ShoppingCart: { GrandTotal: total } });
    }
    sales.push(body);
    return Response.json(decline ? { PaymentProcessingFailures: [{ Message: "Card declined" }] } : { ShoppingCart: { GrandTotal: total, Id: "sale-1" } });
  }
  throw new Error(`Unexpected mock request ${url.pathname}`);
};

function cookie() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.SESSION_SECRET).digest(), iv);
  const payload = { authMode: "created-client", clientId: "42", user: { email: "credit-test@example.invalid" }, exp: Math.floor(Date.now() / 1000) + 300 };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return `cave_session=${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}

let requestCount = 0;
async function request(path, { method = "POST", body, signedIn = true } = {}) {
  const req = Readable.from(body == null ? [] : [JSON.stringify(body)]);
  Object.assign(req, {
    url: path, method,
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json", ...(signedIn ? { cookie: cookie() } : {}) },
    socket: { remoteAddress: `account-credit-test-${requestCount++}` }
  });
  const headers = new Map(); let output = "";
  const res = { statusCode: 200, setHeader(k, v) { headers.set(k.toLowerCase(), v); }, getHeader(k) { return headers.get(k.toLowerCase()); }, end(value = "") { output += value; } };
  await handleApiRequest(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}
const checkout = (extra) => request("/api/cart/checkout", {
  body: { items: [{ id: "100006", kind: "service", name: "4 class pack", price: "$139", quantity: 1 }], ...extra }
});

test("credit split is exact and never negative", () => {
  assert.deepEqual(splitAccountCredit(139, 100), { creditApplied: 100, cardAmount: 39 });
  assert.deepEqual(splitAccountCredit(45, 100), { creditApplied: 45, cardAmount: 0 });
  assert.deepEqual(splitAccountCredit(45, -20), { creditApplied: 0, cardAmount: 45 });
  assert.deepEqual(splitAccountCredit(0.3, 0.1), { creditApplied: 0.1, cardAmount: 0.2 });
  assert.deepEqual(splitAccountCredit(45, "nonsense"), { creditApplied: 0, cardAmount: 45 });
  assert.equal(sameAmount(undefined, 0), false);
  assert.equal(sameAmount(null, 0), false);
});

test("account credit at checkout, fake payment provider only", async (t) => {
  t.after(() => { globalThis.fetch = originalFetch; fs.existsSync = originalExistsSync; fs.readFileSync = originalReadFileSync; syncBuiltinESMExports(); });

  await t.test("normal card checkout is unchanged and never reads the balance", async () => {
    reset();
    const result = await checkout({ storedCardLastFour: "1234" });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(sales[0].Payments, [{ Type: "StoredCard", Metadata: { Amount: 139, LastFour: "1234" } }]);
    assert.equal(balanceCalls.length, 0);
  });

  await t.test("credit pays first and the card covers the rest in one sale", async () => {
    reset();
    const result = await checkout({ storedCardLastFour: "1234", useAccountCredit: true, expectedCardAmount: 39 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(sales.length, 1);
    assert.deepEqual(sales[0].Payments, [
      { Type: "DebitAccount", Metadata: { Amount: 100 } },
      { Type: "StoredCard", Metadata: { Amount: 39, LastFour: "1234" } }
    ]);
    assert.equal(result.body.creditApplied, 100);
    assert.equal(result.body.cardAmount, 39);
    assert.deepEqual(balanceCalls, [["42"]]);
  });

  await t.test("credit that covers everything needs no card", async () => {
    reset(); total = 45;
    const result = await checkout({ useAccountCredit: true, expectedCardAmount: 0 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(sales[0].Payments, [{ Type: "DebitAccount", Metadata: { Amount: 45 } }]);
  });

  const refused = async (name, status, setup, extra) => t.test(name, async () => {
    reset(); setup();
    const result = await checkout({ storedCardLastFour: "1234", useAccountCredit: true, expectedCardAmount: 39, ...extra });
    assert.equal(result.status, status, JSON.stringify(result.body));
    assert.equal(sales.length, 0, "nothing may be charged");
    return result;
  });
  await refused("a balance spent elsewhere stops the sale", 409, () => { balances[0].AccountBalance = 20; });
  await refused("no credit left stops the sale", 409, () => { balances[0].AccountBalance = 0; }, { expectedCardAmount: 139 });
  await refused("a client who owes money can't go further negative", 409, () => { balances[0].AccountBalance = -50; }, { expectedCardAmount: 139 });
  await refused("a changed price stops the sale", 409, () => { total = 159; });
  await refused("a missing expected amount stops the sale", 409, () => {}, { expectedCardAmount: undefined });
  await refused("an unreadable balance stops the sale", 503, () => { balanceDown = true; });
  await refused("another client's balance is never used", 503, () => { balances = [{ Id: "99", AccountBalance: 500 }]; });
  await refused("an unconfirmed total stops the sale", 503, () => { quoteDown = true; });
  await refused("part credit without a card stops the sale", 400, () => {}, { storedCardLastFour: undefined });

  await t.test("a declined card reports failure", async () => {
    reset(); decline = true;
    const result = await checkout({ storedCardLastFour: "1234", useAccountCredit: true, expectedCardAmount: 39 });
    assert.equal(result.status, 402);
    assert.equal(result.body.ok, false);
  });

  await t.test("the balance route shows only the signed-in client's positive credit", async () => {
    const get = (options) => request("/api/client/account-credit", { method: "GET", ...options });
    reset(); assert.equal((await get()).body.accountCredit, 100);
    reset(); balances[0].AccountBalance = -50; assert.equal((await get()).body.accountCredit, 0);
    reset(); balanceDown = true; assert.deepEqual((await get()).body, { ok: true, accountCredit: 0, unavailable: true });
    reset(); assert.equal((await get({ signedIn: false })).body.accountCredit, 0);
    assert.equal(balanceCalls.length, 0);
  });
});
