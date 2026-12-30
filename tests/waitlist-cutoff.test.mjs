import assert from "node:assert/strict";
import test from "node:test";
import { isWaitlistClosed, waitlistCutoff } from "../src/waitlist.js";
import { clearEarlyWaitlists, handleWaitlistCutoffRequest } from "../server/waitlistCutoff.mjs";

test("early classes close at 11 PM the night before, others 1 hour before", () => {
  assert.equal(waitlistCutoff("2027-01-01T06:00:00"), "2026-12-31T23:00");
  assert.equal(waitlistCutoff("2027-01-04T07:30:00"), "2027-01-03T23:00");
  assert.equal(waitlistCutoff("2027-01-04T08:00:00"), "2027-01-04T07:00");
  assert.equal(waitlistCutoff("2027-01-04T18:15:00"), "2027-01-04T17:15");
  assert.equal(waitlistCutoff("bad"), null);
  // Winter: Chicago is UTC-6. Summer: UTC-5.
  assert.equal(isWaitlistClosed("2027-01-05T06:00:00", new Date("2027-01-05T04:59:00Z")), false);
  assert.equal(isWaitlistClosed("2027-01-05T06:00:00", new Date("2027-01-05T05:00:00Z")), true);
  assert.equal(isWaitlistClosed("2027-07-06T07:00:00", new Date("2027-07-06T03:59:00Z")), false);
  assert.equal(isWaitlistClosed("2027-07-06T07:00:00", new Date("2027-07-06T04:00:00Z")), true);
  assert.equal(isWaitlistClosed("2027-01-05T09:00:00", new Date("2027-01-05T13:59:00Z")), false);
  assert.equal(isWaitlistClosed("2027-01-05T09:00:00", new Date("2027-01-05T14:00:00Z")), true);
});

function studio({ classes, entries, ignoreRemoval = false }) {
  const calls = [];
  return {
    calls,
    deps: {
      getMindbodyActionToken: async () => "token",
      httpError: (status, message) => Object.assign(new Error(message), { status }),
      bookingRequest: async (path, { params }) => {
        calls.push(path);
        if (path === "/class/classes") return { Classes: classes };
        if (path === "/class/waitlistentries") return { WaitlistEntries: entries };
        assert.equal(path, "/class/removefromwaitlist");
        const gone = params["request.waitlistEntryIds"];
        calls.removed = gone;
        if (!ignoreRemoval) entries = entries.filter((entry) => !gone.includes(entry.Id));
        return {};
      }
    }
  };
}
const day = "2027-01-05";
const classes = [
  { Id: 1, StartDateTime: `${day}T06:00:00`, TotalBookedWaitlist: 2 },
  { Id: 2, StartDateTime: `${day}T07:00:00`, TotalBookedWaitlist: 1 },
  { Id: 3, StartDateTime: `${day}T08:00:00`, TotalBookedWaitlist: 3 },
  { Id: 4, StartDateTime: `${day}T06:00:00`, TotalBookedWaitlist: 1, IsCanceled: true }
];
// Mindbody returning too much must never remove another class's waitlist.
const entries = [{ Id: 11, ClassId: 1 }, { Id: 12, ClassId: 1 }, { Id: 21, ClassId: 2 }, { Id: 31, ClassId: 3 }, { Id: 99 }];
const elevenPm = new Date("2027-01-05T05:20:00Z");

test("11 PM job clears only tomorrow's early waitlists", async () => {
  const { deps, calls } = studio({ classes, entries });
  assert.deepEqual(await clearEarlyWaitlists(deps, elevenPm), { date: day, classIds: [1, 2], removed: 3, remaining: 0 });
  assert.deepEqual(calls.removed, [11, 12, 21]);
  // Repeated entries are counted and removed once.
  const twice = studio({ classes, entries: [...entries, ...entries] });
  assert.equal((await clearEarlyWaitlists(twice.deps, elevenPm)).removed, 3);
  assert.deepEqual(twice.calls.removed, [11, 12, 21]);
  assert.equal(calls.length, 4);
});

test("11 PM job makes one call when nobody is waitlisted", async () => {
  const { deps, calls } = studio({ classes: [{ ...classes[0], TotalBookedWaitlist: 0 }, classes[2]], entries });
  assert.equal((await clearEarlyWaitlists(deps, elevenPm)).removed, 0);
  assert.equal(calls.length, 1);
});

test("UTC runs outside 11 PM and midnight studio time call nothing, winter and summer", async () => {
  for (const [time, runs] of [["2027-01-05T04:10:00Z", false], ["2027-01-05T05:10:00Z", true], ["2027-01-05T06:10:00Z", true], ["2027-07-06T04:10:00Z", true], ["2027-07-06T05:10:00Z", true], ["2027-07-06T06:10:00Z", false]]) {
    const { deps, calls } = studio({ classes: [], entries: [] });
    await clearEarlyWaitlists(deps, new Date(time));
    assert.equal(calls.length > 0, runs, time);
  }
});

test("the midnight sweep clears the same morning, not the next day", async () => {
  const { deps } = studio({ classes, entries });
  assert.deepEqual(await clearEarlyWaitlists(deps, new Date("2027-01-05T06:30:00Z")), { date: day, classIds: [1, 2], removed: 3, remaining: 0 });
});

test("an unreadable or contradictory answer is a failed run, not a quiet night", async () => {
  await assert.rejects(clearEarlyWaitlists(studio({ classes: undefined, entries }).deps, elevenPm), { status: 502 });
  await assert.rejects(clearEarlyWaitlists(studio({ classes, entries: undefined }).deps, elevenPm), { status: 502 });
  assert.ok((await clearEarlyWaitlists(studio({ classes, entries: [] }).deps, elevenPm)).problem);
  // Class 1 says 2 are waiting but only one is listed: remove them, report it.
  const partial = await clearEarlyWaitlists(studio({ classes, entries: entries.slice(1) }).deps, elevenPm);
  assert.equal(partial.removed, 2);
  assert.ok(partial.problem);
  const unknown = [{ ...classes[0], TotalBookedWaitlist: null }];
  assert.equal((await clearEarlyWaitlists(studio({ classes: unknown, entries: [] }).deps, elevenPm)).problem, undefined);
});

test("reports entries Mindbody did not remove", async () => {
  const { deps } = studio({ classes, entries, ignoreRemoval: true });
  assert.equal((await clearEarlyWaitlists(deps, elevenPm)).remaining, 3);
});

test("refuses callers without the cron secret", async () => {
  const { deps, calls } = studio({ classes, entries });
  await assert.rejects(handleWaitlistCutoffRequest({ headers: {} }, { setHeader() {} }, deps), { status: 401 });
  assert.equal(calls.length, 0);
});
