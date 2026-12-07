// The CDN may hand the page an older leaderboard snapshot at once while it
// rebuilds a fresh one in the background. These helpers let the page tell how
// old its copy is (using only server clocks, so a wrong phone clock does not
// matter) and fetch again within seconds when it is behind.

export const LEADERBOARD_REFRESH_MS = 3 * 60 * 1000;
// A snapshot older than one refresh cycle (plus slack for network timing) is
// behind what the server would build now.
export const LEADERBOARD_STALE_AFTER_MS = LEADERBOARD_REFRESH_MS + 30 * 1000;
// Bounded quick re-fetches while the background rebuild finishes.
export const LEADERBOARD_CATCH_UP_DELAYS_MS = [4000, 8000, 15000, 30000];

// Age of the snapshot when it reached the browser: how old it was when the
// CDN stored it (Date header minus updatedAt) plus how long the CDN held it
// (Age header). Falls back to the browser clock when headers are missing.
export function snapshotAgeMs(updatedAt, dateHeader, ageHeader, nowMs = Date.now()) {
  const updated = Date.parse(updatedAt || "");
  if (!Number.isFinite(updated)) return 0;
  const served = Date.parse(dateHeader || "");
  const heldSeconds = Number(ageHeader);
  if (Number.isFinite(served)) {
    return Math.max(0, served - updated) + (Number.isFinite(heldSeconds) && heldSeconds > 0 ? heldSeconds * 1000 : 0);
  }
  return Math.max(0, nowMs - updated);
}

export function isSnapshotBehind(ageMs) {
  return ageMs > LEADERBOARD_STALE_AFTER_MS;
}
