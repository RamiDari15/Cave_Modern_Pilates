// One bounded membership check per interval while the tab is visible
// (default 15 minutes: each check costs about 3 billed Mindbody calls, and the
// pass itself only changes when it is used or renews at the month start).
// Focus/visibility events share the same cooldown and in-flight guard; hidden
// tabs never poll.
export const GUEST_PASS_REFRESH_MS = 15 * 60 * 1000;

export function watchGuestPassRenewal({ window, document, refresh, now = () => new Date(), intervalMs = GUEST_PASS_REFRESH_MS }) {
  let active = true;
  let pending = false;
  let lastAttempt = Number(now());
  let failures = 0;
  const check = async () => {
    const timestamp = Number(now());
    const cooldown = Math.min(intervalMs * 2 ** failures, Math.max(intervalMs * 5, 900_000));
    if (!active || pending || document.visibilityState === "hidden" || timestamp - lastAttempt < cooldown) return;
    pending = true;
    lastAttempt = timestamp;
    try {
      await refresh(() => active);
      failures = 0;
    } catch {
      failures = Math.min(failures + 1, 3);
    } finally {
      pending = false;
    }
  };
  const onFocus = () => { void check(); };
  const onVisible = () => { if (document.visibilityState === "visible") void check(); };
  const interval = window.setInterval(() => { void check(); }, intervalMs);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    active = false;
    window.clearInterval(interval);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
