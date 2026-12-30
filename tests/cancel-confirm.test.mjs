import test from "node:test";
import assert from "node:assert/strict";
import { cancelConfirmCopy, hoursUntilClass, isLateCancel } from "../src/cancelConfirm.js";

// 2026-12-08 15:00 UTC = 09:00 in Chicago (CST, UTC-6).
const now = Date.parse("2026-12-08T15:00:00Z");
const item = (startDateTime) => ({ className: "Cave Sculpt", date: "Tue, Dec 8", time: "6:00 PM", startDateTime });

test("hours until class use studio (Chicago) time for offset-free Mindbody times", () => {
  assert.equal(hoursUntilClass("2026-12-08T18:00:00", now), 9);
  assert.equal(hoursUntilClass("2026-12-09T09:00:00", now), 24);
  assert.equal(hoursUntilClass("2026-12-08T18:00:00-06:00", now), 9);
  assert.equal(hoursUntilClass("", now), null);
});

test("late cancel only inside 12 hours", () => {
  assert.equal(isLateCancel("2026-12-08T20:59:00", now), true);
  assert.equal(isLateCancel("2026-12-08T21:00:00", now), false);
  assert.equal(isLateCancel("2026-12-10T09:00:00", now), false);
  assert.equal(isLateCancel(undefined, now), false);
});

test("own booking copy names the class and warns about the late fee", () => {
  const early = cancelConfirmCopy("unbook", item("2026-12-09T18:00:00"), now);
  assert.equal(early.question, "Cancel your spot in Cave Sculpt on Tue, Dec 8 at 6:00 PM?");
  assert.equal(early.late, false);
  assert.match(early.note, /free of charge up to 12 hours/);
  assert.equal(early.keepLabel, "Keep my spot");

  const late = cancelConfirmCopy("unbook", item("2026-12-08T18:00:00"), now);
  assert.equal(late.late, true);
  assert.match(late.note, /late cancellation/);
  assert.match(late.note, /\$20/);
  assert.equal(late.confirmLabel, "Late cancel");
  // The server found the 12-hour mark has passed even though this clock says 33 hours.
  assert.equal(cancelConfirmCopy("unbook", item("2026-12-09T18:00:00"), now, true).late, true);
});

test("guest and waitlist copy", () => {
  const guest = cancelConfirmCopy("guest", item("2026-12-08T18:00:00"), now);
  assert.match(guest.question, /guest's spot in Cave Sculpt/);
  assert.equal(guest.late, false);
  const waitlist = cancelConfirmCopy("waitlist", item("2026-12-08T18:00:00"), now);
  assert.equal(waitlist.question, "Leave the waitlist for Cave Sculpt on Tue, Dec 8 at 6:00 PM?");
  assert.equal(waitlist.keepLabel, "Stay on waitlist");
  assert.match(waitlist.note, /back of the waitlist/);
  const closed = cancelConfirmCopy("waitlist", item("2026-12-08T18:00:00"), Date.parse("2026-12-08T23:30:00Z"));
  assert.match(closed.note, /waitlist is closed/);
});
