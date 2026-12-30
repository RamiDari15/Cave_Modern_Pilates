// Shared by the cart and the server so the split a client sees is the split
// that is charged. Works in cents to avoid floating point drift.
const toCents = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};

// Credit never goes below zero: a Mindbody balance is negative when the client
// owes the studio, and that must not be treated as money to spend.
export function splitAccountCredit(total, balance) {
  const totalCents = Math.max(toCents(total), 0);
  const creditCents = Math.min(totalCents, Math.max(toCents(balance), 0));
  return { creditApplied: creditCents / 100, cardAmount: (totalCents - creditCents) / 100 };
}

export function sameAmount(a, b) {
  return typeof a === "number" && Number.isFinite(a) && toCents(a) === toCents(b);
}
