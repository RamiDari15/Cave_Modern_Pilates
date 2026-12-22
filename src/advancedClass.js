// Studio rule (Dec 2026): Cave Power Hour and Cave Intensified are advanced
// classes. A client needs this many completed Cave classes before booking one
// or joining its waitlist. Staff can still add anyone at the front desk.
export const ADVANCED_CLASS_MINIMUM = 10;
export const ADVANCED_CLASS_LOCKED = "ADVANCED_CLASS_LOCKED";
export const ADVANCED_CLASS_LABEL = `Advanced: ${ADVANCED_CLASS_MINIMUM} classes first`;

export function isAdvancedClassName(name) {
  return /power\s*hour|intensified/i.test(String(name || ""));
}

export function advancedClassMessage(className, completed) {
  const name = String(className || "").trim() || "This";
  const count = Math.max(0, Math.floor(Number(completed) || 0));
  const progress = count === 0 ? "you haven't taken one yet" : `you've taken ${count} so far`;
  return `${name} is an advanced class. You can book it after ${ADVANCED_CLASS_MINIMUM} Cave classes, and ${progress}. Try Cave Intro or Cave Signature first.`;
}
