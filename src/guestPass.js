import { isAdvancedClassName } from "./advancedClass.js";

export const GUEST_PASS_TIME_ZONE = "America/Detroit";

export function getGuestPassPeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: GUEST_PASS_TIME_ZONE,
    year: "numeric",
    month: "2-digit"
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  return {
    benefitMonth: `${year}-${String(month).padStart(2, "0")}-01`,
    renewsOn: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`
  };
}

export function hasAvailableMonthlyGuestPass(eligibility) {
  const guestPass = eligibility?.monthlyGuestPass;
  return guestPass?.eligible === true && guestPass?.available === true;
}

// Classes the monthly guest pass can't be used for. Yalla Move x Cave is a
// weekly all-levels Cave Signature class, so guests are welcome there. The
// advanced classes (Intensified, Power Hour) need prior Cave classes.
const GUEST_PASS_EXCLUDED_CLASS_PATTERN = /latin\s*night/i;

export function isGuestPassRestrictedClass(className) {
  return isAdvancedClassName(className) || GUEST_PASS_EXCLUDED_CLASS_PATTERN.test(String(className || ""));
}

function monthName(benefitMonth) {
  const value = new Date(`${String(benefitMonth || "").slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(value.getTime())
    ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" }).format(value)
    : "this month";
}

function shortDate(day) {
  const value = new Date(`${String(day || "").slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(value.getTime())
    ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(value)
    : "";
}

// Why a signed-in client can't book a guest into this class, or null when they
// can. Shown when they tap "Book Guest", so the button never just disappears.
export function guestBookingBlockReason({ eligibility, className, isFull } = {}) {
  const pass = eligibility?.monthlyGuestPass;
  if (!pass || pass.status === "unavailable") {
    return "We couldn’t check your guest pass right now. Please try again in a minute.";
  }
  if (!pass.eligible) {
    return "Guest passes are included with unlimited memberships. Your current plan doesn’t include one.";
  }
  if (pass.status === "used" || pass.booking) {
    const renews = shortDate(pass.renewsOn);
    return `You’ve already used your ${monthName(pass.benefitMonth)} guest pass.${renews ? ` Your next one is available ${renews}.` : ""}`;
  }
  if (!pass.available) {
    return "A guest booking is still being processed. Please try again in a few minutes.";
  }
  if (isGuestPassRestrictedClass(className)) {
    return `Guest passes can’t be used for ${String(className || "this class").trim()}. Please pick another class.`;
  }
  if (isFull) {
    return "This class is full. Guests can only be booked into classes with open spots.";
  }
  return null;
}
