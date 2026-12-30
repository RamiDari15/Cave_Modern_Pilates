import { isWaitlistClosed } from "./waitlist.js";

// Text and timing for the "are you sure?" step shown before a client cancels
// a booking, a guest booking, or leaves a waitlist on the schedule.

export const LATE_CANCEL_HOURS = 12;
export const LATE_CANCEL_FEE = "$20";

const studioClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

// Hours from now until the class starts. Mindbody's offset-free timestamps are
// studio-local (Chicago), so both sides are compared on the studio clock.
export function hoursUntilClass(startDateTime, now = Date.now()) {
  const start = String(startDateTime || "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start)) return null;
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(start);
  const current = hasOffset ? Number(now) : Date.parse(studioClock.format(new Date(now)).replace(" ", "T") + "Z");
  const begins = Date.parse(hasOffset ? start : start + "Z");
  if (!Number.isFinite(begins) || !Number.isFinite(current)) return null;
  return (begins - current) / 3_600_000;
}

export function isLateCancel(startDateTime, now = Date.now()) {
  const hours = hoursUntilClass(startDateTime, now);
  return hours !== null && hours < LATE_CANCEL_HOURS;
}

// kind: "unbook" (own booking), "guest" (guest pass booking), "waitlist".
export function cancelConfirmCopy(kind, classItem = {}, now = Date.now(), forceLate = false) {
  const className = classItem.className || "this class";
  const when = [classItem.date, classItem.time ? `at ${classItem.time}` : ""].filter(Boolean).join(" ");
  const classLine = when ? `${className} on ${when}` : className;

  if (kind === "waitlist") {
    return {
      eyebrow: "Leave waitlist",
      title: "Leave the waitlist?",
      question: `Leave the waitlist for ${classLine}?`,
      note: isWaitlistClosed(classItem.startDateTime, new Date(now))
        ? "This waitlist is closed, so you can’t rejoin it. If a spot is open, you can book it."
        : "You will lose your place in line. If you rejoin later, you go to the back of the waitlist.",
      late: false,
      keepLabel: "Stay on waitlist",
      confirmLabel: "Leave waitlist",
      busyLabel: "Leaving…"
    };
  }

  if (kind === "guest") {
    return {
      eyebrow: "Cancel guest booking",
      title: "Cancel your guest's spot?",
      question: `Cancel your guest's spot in ${classLine}?`,
      note: "Your guest loses the spot and your monthly guest pass becomes available again.",
      late: false,
      keepLabel: "Keep guest booked",
      confirmLabel: "Cancel guest spot",
      busyLabel: "Cancelling…"
    };
  }

  // forceLate: the server says the 12-hour mark has passed, whatever this device's clock says.
  const late = forceLate || isLateCancel(classItem.startDateTime, now);
  return {
    eyebrow: "Cancel booking",
    title: "Cancel your spot?",
    question: `Cancel your spot in ${classLine}?`,
    note: late
      ? `This class starts in less than ${LATE_CANCEL_HOURS} hours, so cancelling now counts as a late cancellation. A ${LATE_CANCEL_FEE} late-cancel fee applies, unless you are an unlimited member with a monthly late-cancel waiver left.`
      : `You can cancel free of charge up to ${LATE_CANCEL_HOURS} hours before class.`,
    late,
    keepLabel: "Keep my spot",
    confirmLabel: late ? "Late cancel" : "Cancel my spot",
    busyLabel: "Cancelling…"
  };
}
