// What a visitor chose on the schedule has to survive the trip through sign-in.
// Joining a waitlist and booking are different requests, so the waitlist choice
// travels in the return address and is never turned into a booking.
export function scheduleSignInHref(classId, { waitlist = false } = {}) {
  const returnTo = `/schedule?classId=${classId}${waitlist ? "&join=waitlist" : ""}`;
  return `/api/auth/start?returnTo=${encodeURIComponent(returnTo)}`;
}

export function readScheduleRequest(search) {
  const params = new URLSearchParams(search);
  return { classId: params.get("classId"), wantsWaitlist: params.get("join") === "waitlist" };
}

export const CLASS_OPEN_MESSAGE =
  "A spot is open in this class, so you weren’t added to the waitlist. Book it now if you want it.";

// clientClass: the client's own entry for this class, if any.
// classFull: whether the class still has no open spot.
export function waitlistReturnStep({ clientClass, classFull }) {
  if (clientClass?.type === "waitlist") return { join: false, message: "You’re already on the waitlist for this class." };
  if (clientClass) return { join: false, message: "You’re already booked for this class." };
  if (!classFull) return { join: false, message: CLASS_OPEN_MESSAGE };
  return { join: true, message: "" };
}
