import test from "node:test";
import assert from "node:assert/strict";
import { isSnapshotBehind, snapshotAgeMs, LEADERBOARD_CATCH_UP_DELAYS_MS } from "../src/leaderboardFreshness.js";
import { publicCacheControl } from "../server/leaderboard.mjs";

test("snapshot age uses server clocks: Date minus updatedAt plus CDN Age", () => {
  const updatedAt = "2026-12-07T01:13:16.928Z";
  // Served fresh by the function: under a second old.
  assert.ok(snapshotAgeMs(updatedAt, "Mon, 07 Dec 2026 01:13:17 GMT", null) < 1000);
  // Held 72 s by the CDN.
  assert.equal(Math.round(snapshotAgeMs(updatedAt, "Mon, 07 Dec 2026 01:13:16 GMT", "72") / 1000), 72);
  // A wrong phone clock does not matter when headers are present.
  assert.equal(Math.round(snapshotAgeMs(updatedAt, "Mon, 07 Dec 2026 01:13:16 GMT", "72", Date.parse("2030-01-01")) / 1000), 72);
  // Without headers it falls back to the browser clock.
  assert.equal(snapshotAgeMs(updatedAt, null, null, Date.parse(updatedAt) + 5000), 5000);
  assert.equal(snapshotAgeMs("", null, null), 0);
});

test("only snapshots older than one refresh cycle are treated as behind", () => {
  assert.equal(isSnapshotBehind(2 * 60 * 1000), false);
  assert.equal(isSnapshotBehind(3 * 60 * 1000 + 20 * 1000), false);
  assert.equal(isSnapshotBehind(5 * 60 * 1000), true);
  assert.ok(LEADERBOARD_CATCH_UP_DELAYS_MS.length <= 4, "catch-up fetches stay bounded");
});

test("CDN keeps a snapshot fresh only for its remaining 3-minute life, then serves it stale while rebuilding", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const fresh = publicCacheControl({ updatedAt: new Date(now).toISOString() }, now);
  assert.match(fresh, /s-maxage=170\b/);
  assert.match(fresh, /stale-while-revalidate=3600/);
  assert.match(fresh, /stale-if-error=3600/);
  assert.doesNotMatch(fresh, /must-revalidate/);
  const aged = publicCacheControl({ updatedAt: new Date(now - 120 * 1000).toISOString() }, now);
  assert.match(aged, /s-maxage=50\b/);
  const expired = publicCacheControl({ updatedAt: new Date(now - 10 * 60 * 1000).toISOString() }, now);
  assert.match(expired, /s-maxage=1\b/);
});
