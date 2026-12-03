// Class-count milestones celebrated at the front desk: 5, 10, 25, 50, 75, 100,
// then every 25 classes after that (125, 150, ...).
export const EARLY_MILESTONES = Object.freeze([5, 10, 25, 50, 75, 100]);
export const MILESTONE_STEP_AFTER_100 = 25;

export function isMilestone(count) {
  const n = Number(count);

  if (!Number.isInteger(n) || n <= 0) return false;
  if (n <= 100) return EARLY_MILESTONES.includes(n);
  return n % MILESTONE_STEP_AFTER_100 === 0;
}

export function nextMilestone(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const early = EARLY_MILESTONES.find((milestone) => milestone > n);

  if (early) return early;
  return (Math.floor(n / MILESTONE_STEP_AFTER_100) + 1) * MILESTONE_STEP_AFTER_100;
}

export function previousMilestone(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));

  if (n < EARLY_MILESTONES[0]) return 0;
  if (n <= 100) return [...EARLY_MILESTONES].reverse().find((milestone) => milestone <= n);
  return Math.floor(n / MILESTONE_STEP_AFTER_100) * MILESTONE_STEP_AFTER_100;
}

export function ordinal(count) {
  const n = Math.floor(Number(count) || 0);
  const mod100 = n % 100;

  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

// Client-facing milestones shown on /account: 10, 25, 50, 100, 150, 200, then
// every 50 classes (250, 300, ...). These match the Klaviyo class milestone
// emails (10/25/50/100). The staff front desk keeps its denser ladder above.
export const CLIENT_MILESTONES = Object.freeze([10, 25, 50, 100, 150, 200]);
export const CLIENT_MILESTONE_STEP_AFTER_200 = 50;
const CLIENT_LADDER_SIZE = 5;
const CLIENT_LADDER_BEHIND = 2;
const RECENT_CELEBRATION_DAYS = 14;

export function isClientMilestone(count) {
  const n = Number(count);

  if (!Number.isInteger(n) || n <= 0) return false;
  if (n <= 200) return CLIENT_MILESTONES.includes(n);
  return n % CLIENT_MILESTONE_STEP_AFTER_200 === 0;
}

export function nextClientMilestone(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const early = CLIENT_MILESTONES.find((milestone) => milestone > n);

  if (early) return early;
  return (Math.floor(n / CLIENT_MILESTONE_STEP_AFTER_200) + 1) * CLIENT_MILESTONE_STEP_AFTER_200;
}

export function previousClientMilestone(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));

  if (n < CLIENT_MILESTONES[0]) return 0;
  if (n <= 200) return [...CLIENT_MILESTONES].reverse().find((milestone) => milestone <= n);
  return Math.floor(n / CLIENT_MILESTONE_STEP_AFTER_200) * CLIENT_MILESTONE_STEP_AFTER_200;
}

// Five milestones around the client's position: up to two already reached,
// the next goal, then what follows. The page adds an open-ended "and beyond"
// step after these, so the ladder never looks like it stops at 200.
export function clientMilestoneLadder(count) {
  const next = nextClientMilestone(count);
  const all = [...CLIENT_MILESTONES];

  while (all.indexOf(next) === -1 || all.length - all.indexOf(next) < CLIENT_LADDER_SIZE) {
    all.push(all.at(-1) + CLIENT_MILESTONE_STEP_AFTER_200);
  }
  const start = Math.max(0, all.indexOf(next) - CLIENT_LADDER_BEHIND);
  return all.slice(start, start + CLIENT_LADDER_SIZE);
}

function dayDiff(fromIso, toIso) {
  const from = Date.parse(`${String(fromIso).slice(0, 10)}T12:00:00Z`);
  const to = Date.parse(`${String(toIso).slice(0, 10)}T12:00:00Z`);
  return Math.round((to - from) / 86400000);
}

// Turns a client's numbered class history ({ classNumber, start, completed,
// className }) into what the account page shows. `now` is studio-local time.
export function clientMilestoneProgress(visits, now) {
  const list = Array.isArray(visits) ? visits : [];
  const completed = list.filter((visit) => visit.completed);
  const completedCount = completed.length;
  const previous = previousClientMilestone(completedCount);
  const next = nextClientMilestone(completedCount);
  const span = next - previous;
  const reached = completed
    .filter((visit) => isClientMilestone(visit.classNumber))
    .map((visit) => ({ milestone: visit.classNumber, date: visit.start.slice(0, 10) }));
  const latest = reached.at(-1) || null;
  const nextBooked = list.find((visit) => !visit.completed && visit.classNumber === next) || null;

  return {
    completedCount,
    upcomingCount: list.length - completedCount,
    firstClassDate: completed[0]?.start.slice(0, 10) || "",
    previousMilestone: previous,
    nextMilestone: next,
    classesToNext: next - completedCount,
    progress: span > 0 ? Math.min(1, Math.max(0, (completedCount - previous) / span)) : 0,
    ladder: clientMilestoneLadder(completedCount).map((milestone) => ({
      milestone,
      reached: completedCount >= milestone,
      date: reached.find((item) => item.milestone === milestone)?.date || ""
    })),
    reached,
    recentMilestone: latest && now && dayDiff(latest.date, now) <= RECENT_CELEBRATION_DAYS ? latest : null,
    nextMilestoneBooking: nextBooked ? { start: nextBooked.start, className: nextBooked.className } : null
  };
}
