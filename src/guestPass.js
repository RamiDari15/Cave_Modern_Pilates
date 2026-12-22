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
