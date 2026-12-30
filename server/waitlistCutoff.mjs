// Clears the waitlists of tomorrow's early classes at 11 PM studio time.
//
// Mindbody moves people from the waitlist into class by itself and stops at one
// lock window shared by every class. Emptying the early waitlists is the only
// way to stop those moves the night before. Rules: src/waitlist.js.
//
// Every Mindbody call is billed: 1 call on a night with no early waitlist,
// 4 when there is one.
import { isEarlyClass, NIGHT_CUTOFF_HOUR, studioWallClock } from "../src/waitlist.js";
import { addDays, isCronRequest } from "./frontDesk.mjs";

const PAGE = 200;

export async function handleWaitlistCutoffRequest(request, response, deps) {
  response.setHeader("Cache-Control", "no-store");
  if (!isCronRequest(request)) throw deps.httpError(401, "Not allowed.");

  const result = await clearEarlyWaitlists(deps);
  // Counts and class IDs only: no client details in the logs.
  console.log(`[waitlist-cutoff] ${JSON.stringify(result)}`);
  deps.sendJson(response, result.remaining ? 502 : 200, result);
  return true;
}

export async function clearEarlyWaitlists(deps, now = new Date()) {
  const clock = studioWallClock(now);
  // Vercel schedules in UTC, so the job is set for both 04:00 and 05:00 UTC.
  // Only the run that lands in the 11 PM hour in Chicago does anything.
  if (Number(clock.slice(11, 13)) !== NIGHT_CUTOFF_HOUR) return { skipped: "Not 11 PM studio time." };

  const date = addDays(clock.slice(0, 10), 1);
  const token = await deps.getMindbodyActionToken("Waitlist cutoff");
  const data = await deps.bookingRequest("/class/classes", {
    token,
    params: {
      "request.startDateTime": `${date}T00:00:00`,
      "request.endDateTime": `${date}T23:59:59`,
      "request.limit": PAGE
    }
  });
  const classIds = deps.firstListByKey(data, "Classes")
    .filter((item) => !item.IsCanceled && Number(item.Id) > 0)
    .filter((item) => String(item.StartDateTime).startsWith(date) && isEarlyClass(item.StartDateTime))
    // A missing count is checked rather than assumed empty.
    .filter((item) => item.TotalBookedWaitlist == null || Number(item.TotalBookedWaitlist) > 0)
    .map((item) => Number(item.Id));
  if (!classIds.length) return { date, classIds, removed: 0, remaining: 0 };

  const entryIds = await waitlistEntryIds(classIds, token, deps);
  if (!entryIds.length) return { date, classIds, removed: 0, remaining: 0 };

  await deps.bookingRequest("/class/removefromwaitlist", {
    method: "POST",
    token,
    params: { "request.waitlistEntryIds": entryIds }
  });
  // Read back, so a removal Mindbody ignored shows up as a failed run.
  const left = new Set(await waitlistEntryIds(classIds, token, deps));
  const remaining = entryIds.filter((id) => left.has(id)).length;
  return { date, classIds, removed: entryIds.length - remaining, remaining };
}

async function waitlistEntryIds(classIds, token, deps) {
  const data = await deps.bookingRequest("/class/waitlistentries", {
    token,
    params: { "request.classIds": classIds, "request.limit": PAGE }
  });
  const wanted = new Set(classIds);
  // Never trust the filter alone: an entry for any other class must not be removed.
  return [...deps.firstListByKey(data, "WaitlistEntries"), ...deps.firstListByKey(data, "WaitListEntries")]
    .filter((entry) => wanted.has(Number(entry.ClassId || entry.Class?.Id)))
    .map((entry) => Number(entry.Id))
    .filter((id, index, ids) => id > 0 && ids.indexOf(id) === index);
}
