import test from "node:test";
import assert from "node:assert/strict";

const load = () => import(`../src/klaviyoEvents.js?t=${Math.random()}`);
const fake = () => {
  const calls = [];
  globalThis.window = { klaviyo: { identify: async (p) => { calls.push(["identify", p]); }, track: async (n, p) => { calls.push(["track", n, p]); } } };
  return calls;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const contract = { kind: "contract", name: "8 Classes 3 Months", price: "$199" };
test.afterEach(() => { delete globalThis.window; });

test("a signed-in client is identified by email only, before the activity", async () => {
  const calls = fake();
  const { trackViewedMemberships } = await load();
  trackViewedMemberships(" Client@Example.test ");
  await settle();
  assert.deepEqual(calls, [["identify", { email: "client@example.test" }], ["track", "Viewed Memberships", { Page: "/memberships" }]]);
});

test("a page view is sent once, and again after signing in", async () => {
  const calls = fake();
  const { trackViewedMemberships } = await load();
  trackViewedMemberships(); trackViewedMemberships();
  await settle();
  trackViewedMemberships("client@example.test"); trackViewedMemberships("client@example.test");
  await settle();
  assert.deepEqual(calls.map((c) => c[0]), ["track", "identify", "track"]);
});

test("only memberships count as a started membership checkout", async () => {
  const calls = fake();
  const { trackStartedMembershipCheckout } = await load();
  trackStartedMembershipCheckout({ kind: "service", name: "Drop In" }, "client@example.test");
  await settle();
  assert.equal(calls.length, 0);
  trackStartedMembershipCheckout(contract, "client@example.test");
  await settle();
  assert.deepEqual(calls[1], ["track", "Started Membership Checkout", { Membership: "8 Classes 3 Months" }]);
});

test("a missing, blocked or failing Klaviyo script cannot break the page", async () => {
  const { trackStartedMembershipCheckout } = await load();
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract, "client@example.test"));
  globalThis.window = { klaviyo: [] };
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract));
  globalThis.window = { klaviyo: { identify() { throw new Error("blocked"); }, track() {} } };
  assert.doesNotThrow(() => trackStartedMembershipCheckout(contract, "client@example.test"));
  globalThis.window = { klaviyo: { identify: () => Promise.reject(new Error("x")), track: () => Promise.reject(new Error("x")) } };
  trackStartedMembershipCheckout(contract, "client@example.test");
  await settle();
});

test("activity is skipped when the signed-in client could not be identified", async () => {
  const calls = fake();
  globalThis.window.klaviyo.identify = () => Promise.reject(new Error("x"));
  const { trackStartedMembershipCheckout } = await load();
  trackStartedMembershipCheckout(contract, "client@example.test");
  await settle();
  assert.equal(calls.length, 0);
});
