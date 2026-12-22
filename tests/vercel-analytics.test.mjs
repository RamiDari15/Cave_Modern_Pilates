import test from "node:test";
import assert from "node:assert/strict";
import { scrubAnalyticsEvent, startVercelAnalytics, stripAnalyticsUrl } from "../src/vercelAnalytics.js";

test("analytics URLs keep the path and utm tags only", () => {
  assert.equal(stripAnalyticsUrl("https://www.cavemodernpilates.com/account?code=secret&email=a%40b.test#x"), "https://www.cavemodernpilates.com/account");
  assert.equal(
    stripAnalyticsUrl("https://www.cavemodernpilates.com/newbie?utm_source=facebook&fbclid=abc&utm_campaign=intro"),
    "https://www.cavemodernpilates.com/newbie?utm_source=facebook&utm_campaign=intro"
  );
  assert.equal(stripAnalyticsUrl("/schedule?token=1"), "/schedule");
  assert.deepEqual(scrubAnalyticsEvent({ type: "pageview", url: "https://x.test/a?email=z" }), { type: "pageview", url: "https://x.test/a" });
});

test("Vercel Analytics loads once, only in production builds", () => {
  const calls = [];
  const injectFn = (props) => calls.push(props);
  globalThis.window = {};
  assert.equal(startVercelAnalytics({ production: false, injectFn }), false);
  assert.equal(calls.length, 0);
  assert.equal(startVercelAnalytics({ production: true, injectFn }), true);
  assert.equal(startVercelAnalytics({ production: true, injectFn }), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].mode, "production");
  assert.equal(calls[0].beforeSend({ url: "https://x.test/p?code=1" }).url, "https://x.test/p");
  delete globalThis.window;
});
