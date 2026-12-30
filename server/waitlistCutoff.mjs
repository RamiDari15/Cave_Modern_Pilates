// Clears the next morning's early-class waitlists at 11 PM studio time, and
// sweeps again at midnight. The second run retries a failed first one and
// catches anyone who joined in Mindbody's own app after it.
//
// Mindbody moves people from the waitlist into class by itself and stops at one
// lock window shared by every class. Emptying the early waitlists is the only
// way to stop those moves the night before. Rules: src/waitlist.js.
//
// Every Mindbody call is billed: 1 call per run with no early waitlist, 4 with
// one, plus a staff token call when the server has none cached.
import { isEarlyClass, NIGHT_CUTOFF_HOUR, studioWallClock } from "../src/waitlist.js";
import { addDays, isCronRequest } from "./frontDesk.mjs";

const PAGE = 200;

export async function handleWaitlistCutoffRequest(request, response, deps) {
  response.setHeader("Cache-Control", "no-store");
  if (!isCronRequest(request)) throw deps.httpError(401, "Not allowed.");

  const result = await clearEarlyWaitlists(deps);
  // Counts and class IDs only: no client details in the logs.
  console.log(`[waitlist-cutoff] ${JSON.stringify(result)}`);
  deps.sendJson(response, result.remaining || result.problem ? 502 : 200, result);
  return true;
}

export async function clearEarlyWaitlists(deps, now = new Date()) {
  const clock = studioWallClock(now);
  // Vercel schedules in UTC, so the job is set for 04:00, 05:00 and 06:00 UTC.
  // Only runs in the 11 PM and midnight hours in Chicago do anything.
  const hour = Number(clock.slice(11, 13));
  if (hour !== NIGHT_CUTOFF_HOUR && hour !== 0) return { skipped: "Not 11 PM or midnight studio time." };

  const date = hour === 0 ? clock.slice(0, 10) : addDays(clock.slice(0, 10), 1);
  const token = await deps.getMindbodyActionToken("Waitlist cutoff");
  const data = await deps.bookingRequest("/class/classes", {
    token,
    params: {
      "request.startDateTime": `${date}T00:00:00`,
      "request.endDateTime": `${date}T23:59:59`,
      "request.limit": PAGE
    }
  });
  // An unreadable answer must not look like a quiet night.
  if (!Array.isArray(data?.Classes)) throw deps.httpError(502, "Mindbody did not return a class list.");
  const classIds = deps.firstListByKey(data, "Classes")
    .filter((item) => !item.IsCanceled && Number(item.Id) > 0)
    .filter((item) => String(item.StartDateTime).startsWith(date) && isEarlyClass(item.StartDateTime))
    // A missing count is checked rather than assumed empty.
    .filter((item) => item.TotalBookedWaitlist == null || Number(item.TotalBookedWaitlist) > 0)
    .map((item) => Number(item.Id));
  if (!classIds.length) return { date, classIds, removed: 0, remaining: 0 };

  const entryIds = await waitlistEntryIds(classIds, token, deps);
  if (!entryIds.length) return { date, classIds, removed: 0, remaining: 0, problem: "Classes show a waitlist but Mindbody listed nobody on it." };

  await deps.bookingRequest("/class/removefromwaitlist", {
    method: "POST",
    token,
    params: { "request.waitlistEntryIds": entryIds }
  });
  // Read back, so a removal Mindbody ignored shows up as a failed run.
  const left = await waitlistEntryIds(classIds, token, deps);
  const removed = entryIds.filter((id) => !left.includes(id)).length;
  return { date, classIds, removed, remaining: left.length };
}

async function waitlistEntryIds(classIds, token, deps) {
  const data = await deps.bookingRequest("/class/waitlistentries", {
    token,
    params: { "request.classIds": classIds, "request.limit": PAGE }
  });
  if (!Array.isArray(data?.WaitlistEntries) && !Array.isArray(data?.WaitListEntries)) {
    throw deps.httpError(502, "Mindbody did not return the waitlist.");
  }
  const wanted = new Set(classIds);
  // Never trust the filter alone: an entry for any other class must not be removed.
  return [...deps.firstListByKey(data, "WaitlistEntries"), ...deps.firstListByKey(data, "WaitListEntries")]
    .filter((entry) => wanted.has(Number(entry.ClassId || entry.Class?.Id)))
    .map((entry) => Number(entry.Id))
    .filter((id, index, ids) => id > 0 && ids.indexOf(id) === index);
}
