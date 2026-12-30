// Cave limits each class waitlist to five clients; honor smaller provider limits.
export function waitlistAvailability(count, providerLimit) {
  const configured = Number(providerLimit);
  const limit = Number.isFinite(configured) && configured > 0 ? Math.min(5, configured) : 5;
  const size = Math.max(0, Number(count) || 0);
  return { waitlistSize: size, maxWaitlistSize: limit, waitlistFull: size >= limit };
}

// Waitlists close 1 hour before class. Classes that start before 8 AM (the 6 and
// 7 AM classes) close at 11 PM the night before, so nobody is moved into class
// while asleep. Mindbody's own lock window is one number for every class, so the
// nightly job in server/waitlistCutoff.mjs clears the early ones.
// Times are studio wall-clock strings: "YYYY-MM-DDTHH:MM".
const EARLY_CLASS_BEFORE_HOUR = 8;
export const NIGHT_CUTOFF_HOUR = 23;

const STUDIO_CLOCK = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
});

export function studioWallClock(now = new Date()) {
  const part = Object.fromEntries(STUDIO_CLOCK.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

export function isEarlyClass(startDateTime) {
  const match = /^\d{4}-\d{2}-\d{2}T(\d{2}):\d{2}/.exec(String(startDateTime || ""));
  return Boolean(match) && Number(match[1]) < EARLY_CLASS_BEFORE_HOUR;
}

export function waitlistCutoff(startDateTime) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(startDateTime || ""));
  if (!match) return null;
  // UTC is used only for calendar math on wall-clock values.
  const cutoff = new Date(`${match[1]}T${match[2]}:00Z`);
  if (isEarlyClass(startDateTime)) {
    cutoff.setUTCDate(cutoff.getUTCDate() - 1);
    cutoff.setUTCHours(NIGHT_CUTOFF_HOUR, 0);
  } else {
    cutoff.setUTCHours(cutoff.getUTCHours() - 1);
  }
  return cutoff.toISOString().slice(0, 16);
}

export function isWaitlistClosed(startDateTime, now = new Date()) {
  const cutoff = waitlistCutoff(startDateTime);
  return cutoff !== null && studioWallClock(now) >= cutoff;
}

export function waitlistClosedMessage(startDateTime) {
  return isEarlyClass(startDateTime)
    ? "The waitlist for this class closed at 11 PM the night before. If a spot opens, you can still book it on the schedule."
    : "The waitlist for this class closed 1 hour before class. If a spot opens, you can still book it on the schedule.";
}
