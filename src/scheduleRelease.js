export function scheduleReleaseDate(classDate, member = false) {
  const match = String(classDate || '').match(/^(\d{4})-(\d{2})-/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 2, member ? 18 : 20));
  return date.toISOString().slice(0, 10);
}
export function isScheduleReleased(classDate, member, studioDate) {
  const release = scheduleReleaseDate(classDate, member);
  return Boolean(release && String(studioDate).slice(0, 10) >= release);
}
// Members see next month's classes from the 18th, everyone else from the 20th,
// so only on the 18th and 19th does a member's class list differ from the
// public one.
export function isMemberEarlyReleaseWindow(studioDate) {
  const day = Number(String(studioDate || '').slice(8, 10));
  return day === 18 || day === 19;
}
