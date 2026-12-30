import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const load = () => import(`../src/klaviyoEvents.js?t=${Math.random()}`);
const fake = () => {
  const calls = [];
  globalThis.window = { klaviyo: { identify: async (p) => { calls.push(["identify", p]); }, track: async (n, p) => { calls.push(["track", n, p]); } } };
  return calls;
};
const client = (email) => ({ signedIn: true, user: { email } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const contract = { kind: "contract", name: "8 Classes 3 Months", price: "$199" };
test.afterEach(() => { delete globalThis.window; });

test("a signed-in client is identified by email only, before the activity", async () => {
  const calls = fake();
  const { trackViewedMemberships } = await load();
  trackViewedMemberships(client(" Client@Example.test "));
  await settle();
  assert.deepEqual(calls, [["identify", { email: "client@example.test" }], ["track", "Viewed Memberships", { Page: "/memberships" }]]);
});

test("a page view is sent once, and again after signing in", async () => {
  const calls = fake();
  const { trackViewedMemberships } = await load();
  trackViewedMemberships(); trackViewedMemberships();
  await settle();
  trackViewedMemberships(client("client@example.test")); trackViewedMemberships(client("client@example.test"));
  trackViewedMemberships(null); trackViewedMemberships(client("client@example.test"));
  await settle();
  assert.deepEqual(calls.map((c) => c[0]), ["track", "identify", "track"]);
});

test("only memberships count as a started membership checkout", async () => {
  const calls = fake();
  const { trackStartedMembershipCheckout } = await load();
  trackStartedMembershipCheckout({ kind: "service", name: "Drop In" }, client("client@example.test"));
  await settle();
  assert.equal(calls.length, 0);
  trackStartedMembershipCheckout(contract, client("client@example.test"));
  await settle();
  assert.deepEqual(calls[1], ["track", "Started Membership Checkout", { Membership: "8 Classes 3 Months" }]);
});

test("a missing, blocked or failing Klaviyo script cannot break the page", async () => {
  const { trackStartedMembershipCheckout } = await load();
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract, client("client@example.test")));
  globalThis.window = { klaviyo: [] };
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract, client("client@example.test")));
  globalThis.window = { klaviyo: { identify() { throw new Error("blocked"); }, track() {} } };
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract, client("client@example.test")));
  globalThis.window = { klaviyo: { identify: () => Promise.reject(new Error("x")), track: () => Promise.reject(new Error("x")) } };
  trackStartedMembershipCheckout(contract, client("client@example.test"));
  await settle();
});

test("activity is skipped when the signed-in client could not be identified", async () => {
  const calls = fake();
  globalThis.window.klaviyo.identify = () => Promise.reject(new Error("x"));
  const { trackStartedMembershipCheckout } = await load();
  trackStartedMembershipCheckout(contract, client("client@example.test"));
  await settle();
  assert.equal(calls.length, 0);
});

test("a signed-in client without an email, or a signed-out buyer, sends nothing", async () => {
  const calls = fake();
  const { trackStartedMembershipCheckout, trackViewedMemberships } = await load();
  trackViewedMemberships({ signedIn: true, user: {} });
  trackStartedMembershipCheckout(contract, { signedIn: true, user: {} });
  trackStartedMembershipCheckout(contract, null);
  await settle();
  assert.equal(calls.length, 0);
});

test("the memberships page loads Klaviyo like the home page", async () => {
  const [home, memberships] = await Promise.all(["index.html", "memberships.html"].map((file) => readFile(new URL(`../${file}`, import.meta.url), "utf8")));
  const snippet = home.slice(home.indexOf("<script async type=\"text/javascript\" src=\"https://static.klaviyo.com"), home.lastIndexOf("</body>")).trim();
  assert.match(snippet, /klaviyo\.js\?company_id=RzBGun/);
  assert.ok(memberships.includes(snippet));
});
