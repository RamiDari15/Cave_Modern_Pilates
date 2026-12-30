import test from "node:test";
import assert from "node:assert/strict";
import { readScheduleRequest, scheduleSignInHref, waitlistReturnStep } from "../src/scheduleSignIn.js";

const returnSearch = (href) => new URL(new URL(href, "https://cave.test").searchParams.get("returnTo"), "https://cave.test").search;

test("a waitlist request survives sign-in and is not a booking request", () => {
  assert.deepEqual(readScheduleRequest(returnSearch(scheduleSignInHref(900, { waitlist: true }))), { classId: "900", wantsWaitlist: true });
  assert.deepEqual(readScheduleRequest(returnSearch(scheduleSignInHref(602))), { classId: "602", wantsWaitlist: false });
});

test("after sign-in the waitlist is joined only while the class is full", () => {
  assert.equal(waitlistReturnStep({ classFull: true }).join, true);
  assert.equal(waitlistReturnStep({ classFull: false }).join, false);
  assert.match(waitlistReturnStep({ classFull: false }).message, /spot is open/);
});

test("a client who already has the class is not added again", () => {
  assert.match(waitlistReturnStep({ clientClass: { type: "waitlist" }, classFull: true }).message, /already on the waitlist/);
  assert.match(waitlistReturnStep({ clientClass: { type: "booking" }, classFull: true }).message, /already booked/);
  assert.equal(waitlistReturnStep({ clientClass: { type: "booking" }, classFull: true }).join, false);
});
