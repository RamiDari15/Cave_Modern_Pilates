import { LATE_CANCEL_FEE, LATE_CANCEL_HOURS, isLateCancel } from "../src/cancelConfirm.js";

// Mindbody only charges its late-cancel fee when a visit is removed with
// LateCancel: true. LATE_CANCEL_MODE decides who that applies to:
// unset or "off" = nobody, "test:<client id>" = one client, "on" = everyone.
export function lateCancelApplies(clientId, env = process.env) {
  const value = String(env.LATE_CANCEL_MODE || "").trim();
  if (/^on$/i.test(value)) return true;
  const test = /^test:\s*(\S+)$/i.exec(value);
  return Boolean(test) && test[1] === String(clientId);
}

// lookupStart returns the class's start time from Mindbody; the browser's own
// time is never trusted. If it can't be read, the cancel still goes through
// without a fee, so a lookup failure never charges or traps a client.
export async function decideLateCancel({ clientId, clientSaidLate, lookupStart, env = process.env, now = Date.now() }) {
  if (!lateCancelApplies(clientId, env)) return { late: false, needsConfirm: false };
  let start = "";
  try {
    start = await lookupStart();
  } catch (error) {
    console.warn("[late-cancel] class time lookup failed, cancelling without a fee:", error.message);
  }
  if (!start) return { late: false, needsConfirm: false };
  const late = isLateCancel(start, now);
  // The dialog promised a free cancel but the 12-hour mark passed since: ask again.
  return { late, needsConfirm: late && clientSaidLate === false };
}

export const LATE_CANCEL_CONFIRM_MESSAGE =
  `This class now starts in less than ${LATE_CANCEL_HOURS} hours, so cancelling counts as a late cancellation and the ${LATE_CANCEL_FEE} fee may apply. You are still booked. Cancel again if you want to go ahead.`;
