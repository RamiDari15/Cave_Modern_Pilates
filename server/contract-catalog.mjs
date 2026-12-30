import { isBlackFridayOffer } from "../src/promotionWindows.js";
// Field definitions: Mindbody Public API v6 Contract and AutopaySchedule models.
// https://github.com/mindbody/Mindbody-API-SDKs/tree/main/PublicAPI
const AMOUNT_FIELDS = [
  "FirstPaymentAmountSubtotal", "FirstPaymentAmountTax", "FirstPaymentAmountTotal",
  "RecurringPaymentAmountSubtotal", "RecurringPaymentAmountTax", "RecurringPaymentAmountTotal",
  "TotalContractAmountSubtotal", "TotalContractAmountTax", "TotalContractAmountTotal",
  "PromoPaymentAmountSubtotal", "PromoPaymentAmountTax", "PromoPaymentAmountTotal",
  "DepositAmount", "DiscountAmount"
];

function amount(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function count(value, allowZero = false) {
  const number = amount(value);
  return Number.isSafeInteger(number) && number >= (allowZero ? 0 : 1) ? number : null;
}

function text(value) {
  return typeof value === "string" && value.trim() ? value : null;
}

function boolean(value) {
  return typeof value === "boolean" ? value : null;
}

export function normalizeMindbodyContract(contract) {
  const autopayEnabled = boolean(contract.AutopayEnabled);
  const autopayTriggerType = text(contract.AutopayTriggerType);
  const schedule = contract.AutopaySchedule;
  const autopaySchedule = schedule && typeof schedule === "object" && !Array.isArray(schedule)
    ? {
      frequencyType: text(schedule.FrequencyType),
      frequencyValue: count(schedule.FrequencyValue),
      frequencyTimeUnit: text(schedule.FrequencyTimeUnit)
    }
    : null;
  const numberOfAutopays = count(contract.NumberOfAutopays);
  let billingPeriod = null;
  let billingInterval = null;
  let commitmentMonths = null;

  if (autopayEnabled === true && autopayTriggerType === "OnSetSchedule") {
    if (autopaySchedule?.frequencyType === "MonthToMonth") {
      // Mindbody leaves FrequencyValue and FrequencyTimeUnit null in this mode.
      billingPeriod = "month";
      billingInterval = 1;
    } else if (autopaySchedule?.frequencyType === "SetNumberOfAutopays" && autopaySchedule.frequencyValue) {
      billingPeriod = { Weekly: "week", Monthly: "month", Yearly: "year" }[autopaySchedule.frequencyTimeUnit] || null;
      billingInterval = billingPeriod ? autopaySchedule.frequencyValue : null;
      // NumberOfAutopays counts payments; it cannot independently establish months.
      if (billingPeriod === "month" && numberOfAutopays) {
        const months = numberOfAutopays * billingInterval;
        commitmentMonths = Number.isSafeInteger(months) ? months : null;
      }
    }
  }

  const amounts = Object.fromEntries(AMOUNT_FIELDS.map((key) => [
    key[0].toLowerCase() + key.slice(1), amount(contract[key])
  ]));
  // Verified production API shape: first-free contracts expose the gross first
  // payment and its discount separately, while the full-term total is already net.
  const recurring = amounts.recurringPaymentAmountTotal;
  const grossFirstFree = isBlackFridayOffer(contract) && commitmentMonths === 12 &&
    contract.FirstAutopayFree === true && contract.LastAutopayFree === false &&
    amounts.depositAmount === 0 && recurring > 0 &&
    amounts.firstPaymentAmountTotal === recurring && amounts.discountAmount === recurring &&
    Math.round(amounts.totalContractAmountTotal * 100) === Math.round(recurring * 100) * 11;
  if (grossFirstFree) {
    amounts.firstPaymentAmountSubtotal = 0;
    amounts.firstPaymentAmountTax = 0;
    amounts.firstPaymentAmountTotal = 0;
  }
  const displayAmount = autopayEnabled === true
    ? amounts.recurringPaymentAmountTotal
    : autopayEnabled === false ? amounts.firstPaymentAmountTotal : null;

  return {
    id: String(contract.Id ?? contract.ContractId ?? ""),
    kind: "contract",
    name: text(contract.Name) || text(contract.ContractName) || "",
    price: displayAmount === null ? "" : `$${displayAmount.toFixed(2)}`,
    description: text(contract.Description) || "",
    contractDetailsSource: "mindbody",
    // Preserve the business's exact terms. Never substitute cached or generated text.
    agreementTerms: typeof contract.AgreementTerms === "string" ? contract.AgreementTerms : "",
    requiresElectronicConfirmation: boolean(contract.RequiresElectronicConfirmation),
    autopayEnabled,
    autopaySchedule,
    autopayTriggerType,
    numberOfAutopays,
    billingPeriod,
    billingInterval,
    commitmentMonths,
    actionUponCompletionOfAutopays: text(contract.ActionUponCompletionOfAutopays),
    clientsChargedOn: text(contract.ClientsChargedOn),
    clientsChargedOnSpecificDate: text(contract.ClientsChargedOnSpecificDate),
    firstAutopayFree: boolean(contract.FirstAutopayFree),
    lastAutopayFree: boolean(contract.LastAutopayFree),
    numberOfPromoAutopays: count(contract.NumberOfPromoAutopays, true),
    ...amounts,
    sellOnline: true,
    requiresWaiver: true,
    requiresTerms: true
  };
}

// A checkout quote describes the exact supported schedule shown to the client.
// It is never used to override the provider's charge amount.
// firstMonthPercentOff accepts only that exact discount on only the first payment.
export function supportedMembershipQuote(contract, { firstMonthPercentOff = 0 } = {}) {
  if (!contract || typeof contract !== "object") return null;
  const soldOnline = contract.SellOnline ?? contract.SoldOnline ?? contract.IsSoldOnline ?? contract.AvailableOnline ?? contract.SellOnlineFlag;
  if (![true, "true", 1, "1"].includes(soldOnline)) return null;
  const item = normalizeMindbodyContract(contract);
  if (!item.agreementTerms.trim() || item.autopayEnabled !== true ||
      item.autopayTriggerType !== "OnSetSchedule" || item.billingPeriod !== "month" || item.billingInterval !== 1 ||
      item.autopaySchedule?.frequencyType !== "SetNumberOfAutopays" ||
      item.autopaySchedule?.frequencyValue !== 1 || item.autopaySchedule?.frequencyTimeUnit !== "Monthly" ||
      item.clientsChargedOn !== "OnSaleDate" ||
      !["ContractExpires", "ContractAutomaticallyRenews"].includes(item.actionUponCompletionOfAutopays)) return null;
  if (firstMonthPercentOff) return percentOffFirstMonthQuote(contract, item, firstMonthPercentOff);
  const months = item.commitmentMonths;
  const blackFriday = isBlackFridayOffer(item);
  if (!Number.isSafeInteger(months) || months < 1 || months >= 9999 || item.numberOfAutopays !== months ||
      item.depositAmount !== 0 ||
      (item.discountAmount !== 0 && !(blackFriday && months === 12 && item.firstAutopayFree === true &&
        item.discountAmount === item.recurringPaymentAmountTotal &&
        amount(contract.FirstPaymentAmountTotal) === item.recurringPaymentAmountTotal)) ||
      (!blackFriday && item.firstAutopayFree !== false) || item.lastAutopayFree !== false) return null;

  const promoFields = ["PromoPaymentAmountSubtotal", "PromoPaymentAmountTax", "PromoPaymentAmountTotal"];
  const noPromoCount = contract.NumberOfPromoAutopays == null || count(contract.NumberOfPromoAutopays, true) === 0;
  const noPromoFields = promoFields.every((field) => contract[field] == null);
  const zeroPromo = promoFields.every((field) => amount(contract[field]) === 0);
  // Mindbody's optional promotional fields are absent on Cave's flat contracts.
  // Accept that shape only with zero fees/free payments and exact totals below.
  // Check raw fields so malformed values normalized to null cannot pass.
  if (!blackFriday && (!noPromoCount || (!noPromoFields && !zeroPromo))) return null;

  const totals = [item.firstPaymentAmountTotal, item.recurringPaymentAmountTotal, item.totalContractAmountTotal];
  const cents = (value) => Math.round(value * 100);
  if (!totals.every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0 &&
      Number.isSafeInteger(cents(value)) && Math.abs(value * 100 - cents(value)) < 0.000001) || totals[1] <= 0) return null;
  if (blackFriday) {
    // Only Cave's explicitly advertised first-month discounts are supported.
    if (![3, 12].includes(months) || item.firstAutopayFree !== (months === 12)) return null;
    const expectedFirst = months === 12 ? 0 : cents(totals[1]) - 3000;
    if (expectedFirst < 0 || cents(totals[0]) !== expectedFirst ||
        cents(totals[2]) !== expectedFirst + cents(totals[1]) * (months - 1)) return null;
    if (months === 12 && (!noPromoCount || (!noPromoFields && !zeroPromo))) return null;
    if (months === 3 && !(noPromoCount && (noPromoFields || zeroPromo)) &&
        !(item.numberOfPromoAutopays === 1 && item.promoPaymentAmountTotal === totals[0] &&
          item.promoPaymentAmountSubtotal !== null && item.promoPaymentAmountTax !== null &&
          cents(item.promoPaymentAmountSubtotal + item.promoPaymentAmountTax) === expectedFirst)) return null;
  } else if (cents(totals[0]) !== cents(totals[1]) || cents(totals[2]) !== cents(totals[1]) * months) return null;

  return {
    agreementTerms: item.agreementTerms,
    firstPaymentAmountTotal: totals[0],
    recurringPaymentAmountTotal: totals[1],
    totalContractAmountTotal: totals[2],
    numberOfAutopays: item.numberOfAutopays,
    billingPeriod: item.billingPeriod,
    billingInterval: item.billingInterval,
    commitmentMonths: months,
    actionUponCompletionOfAutopays: item.actionUponCompletionOfAutopays
  };
}

function percentOffFirstMonthQuote(contract, item, percentOff) {
  const months = item.commitmentMonths;
  if (isBlackFridayOffer(item) || !Number.isSafeInteger(months) || months < 2 || months >= 9999 ||
      item.numberOfAutopays !== months || item.depositAmount !== 0 ||
      item.firstAutopayFree !== false || item.lastAutopayFree !== false) return null;
  const cents = (value) => typeof value === "number" && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
    ? Math.round(value * 100) : null;
  const recurring = cents(item.recurringPaymentAmountTotal);
  const total = cents(item.totalContractAmountTotal);
  const first = cents(item.firstPaymentAmountTotal);
  const discount = cents(item.discountAmount);
  if (!recurring || total === null || first === null || discount === null) return null;
  const expectedDiscount = Math.round(recurring * percentOff / 100);
  const expectedFirst = recurring - expectedDiscount;
  // The full term must be discounted exactly once: never on later months.
  if (total !== expectedFirst + recurring * (months - 1)) return null;
  // Mindbody returns either the net first payment, or the gross one with the
  // discount listed separately (the shape seen on first-month-free contracts).
  const net = first === expectedFirst && [0, expectedDiscount].includes(discount);
  const gross = first === recurring && discount === expectedDiscount;
  if (!net && !gross) return null;
  // Raw checks, so a malformed promo field cannot pass as "absent".
  const promoCount = contract.NumberOfPromoAutopays;
  const promoTotal = contract.PromoPaymentAmountTotal;
  const noPromo = (promoCount == null || count(promoCount, true) === 0) && (promoTotal == null || amount(promoTotal) === 0);
  const onePromo = item.numberOfPromoAutopays === 1 && cents(item.promoPaymentAmountTotal) === expectedFirst;
  if (!noPromo && !onePromo) return null;

  return {
    agreementTerms: item.agreementTerms,
    firstPaymentAmountTotal: expectedFirst / 100,
    recurringPaymentAmountTotal: recurring / 100,
    totalContractAmountTotal: total / 100,
    numberOfAutopays: item.numberOfAutopays,
    billingPeriod: item.billingPeriod,
    billingInterval: item.billingInterval,
    commitmentMonths: months,
    actionUponCompletionOfAutopays: item.actionUponCompletionOfAutopays
  };
}

export function membershipQuoteMatches(contract, submittedQuote, options) {
  const current = supportedMembershipQuote(contract, options);
  return Boolean(current && submittedQuote && typeof submittedQuote === "object" && !Array.isArray(submittedQuote) &&
    Object.entries(current).every(([key, value]) => submittedQuote[key] === value));
}
