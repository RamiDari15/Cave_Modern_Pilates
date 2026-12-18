// Acquire synchronously, before React can render or an async operation can yield.
export function createBookingGuard() {
  let active = false;
  return {
    acquire() { if (active) return false; active = true; return true; },
    release() { active = false; }
  };
}

export function isCancelledVisit(visit) {
  const status = String(visit?.VisitStatus || visit?.BookingStatus || visit?.AppointmentStatus || visit?.Status || "");
  return visit?.IsCanceled === true || visit?.IsCancelled === true || visit?.LateCancelled === true || /cancel/i.test(status);
}

export function isActiveClassBooking(visit, classId) {
  const id = Number(visit?.ClassId || visit?.Class?.Id);
  const status = String(visit?.VisitStatus || visit?.BookingStatus || visit?.Status || "");
  const waitlisted = visit?.IsWaitlisted || visit?.OnWaitlist || visit?.Waitlist === true || visit?.WaitlistEntryId || visit?.WaitListEntryId || /wait\s*list/i.test(status);
  return id === Number(classId) && !isCancelledVisit(visit) && !waitlisted;
}

// One class per day, except Cave Stretch (studio owner rule, Dec 2026).
// A client may hold one non-Stretch class per studio day; Stretch can always be
// added, and booking Stretch never conflicts with another class.
export function isStretchClassName(name) {
  return /stretch/i.test(String(name || ""));
}

function isWaitlistVisit(visit) {
  const status = String(visit?.VisitStatus || visit?.BookingStatus || visit?.Status || "");
  return Boolean(visit?.IsWaitlisted || visit?.OnWaitlist || visit?.Waitlist === true || visit?.WaitlistEntryId || visit?.WaitListEntryId || /wait\s*list/i.test(status));
}

export function visitClassName(visit) {
  return String(visit?.Name || visit?.ClassName || visit?.Class?.ClassDescription?.Name || visit?.Class?.Name || "").trim();
}

// Returns the visit that blocks booking classId, or null. classNameById fills
// in names a visit lacks; a booked class whose name is unknown still blocks.
export function findSameDayConflict(visits, { classId, className, classNameById = new Map() }) {
  if (isStretchClassName(className)) return null;
  return (Array.isArray(visits) ? visits : []).find((visit) => {
    const id = Number(visit?.ClassId || visit?.Class?.Id);
    if (!id || id === Number(classId)) return false;
    if (isCancelledVisit(visit) || isWaitlistVisit(visit)) return false;
    const name = visitClassName(visit) || classNameById.get(id) || "";
    return !isStretchClassName(name);
  }) || null;
}

export function sameDayConflictMessage(visit, className = "") {
  const name = className || visitClassName(visit) || "another class";
  const start = String(visit?.StartDateTime || visit?.Class?.StartDateTime || "");
  const match = start.match(/T(\d{2}):(\d{2})/);
  let when = "";
  if (match) {
    const hour = Number(match[1]);
    when = ` at ${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
  }
  return `You're already booked in ${name}${when} that day. You can book one class per day. Cave Stretch is the only class you can add on the same day. You can still book your guest.`;
}
