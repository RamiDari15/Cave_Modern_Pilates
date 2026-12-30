import React from "react";
import { NEW_YEAR_LAST_DAY, NEW_YEAR_PERCENT_OFF, hasNewYearOffer } from "./promotionWindows";
import "./newYear.css";

// New Year, New You (January 2027). These only render while the offer window is
// open AND the server has verified the discount in Mindbody, so the site never
// advertises a price that checkout can't charge.

export function money(value) {
  return `$${Number(value).toFixed(2).replace(/\.00$/, "")}`;
}

export function newYearOffers(memberships) {
  return (memberships || []).filter((item) => hasNewYearOffer(item));
}

// Current members keep regular pricing, so drop the discount from their cards.
export function withoutNewYearOffer(item) {
  if (!item?.promotion) return item;
  const { promotion, ...regular } = item;
  const monthly = item.recurringPaymentAmountTotal;
  return { ...regular, firstPaymentAmountTotal: monthly, totalContractAmountTotal: Math.round(monthly * 100) * item.numberOfAutopays / 100 };
}

export function newYearBilling(item) {
  if (!hasNewYearOffer(item)) return null;
  return `${money(item.firstPaymentAmountTotal)} for your first month, then ${money(item.recurringPaymentAmountTotal)}/month for the remaining ${item.numberOfAutopays - 1} months.`;
}

export function NewYearAnnouncement({ href }) {
  return <a className="intro-announcement ny-announcement" href={href}>
    <span className="ny-announcement-copy"><span className="ny-announcement-name">New Year, New You: </span><strong>{NEW_YEAR_PERCENT_OFF}% off your first membership month</strong><span className="ny-announcement-detail">. New members, through {NEW_YEAR_LAST_DAY}.</span></span>
    <span className="intro-announcement-link">See memberships</span>
  </a>;
}

const PLAN_ROWS = [["4 classes a month", /\b4\s*class/i], ["8 classes a month", /\b8\s*class/i], ["Unlimited classes", /unlimited/i]];

export function NewYearHomeBand({ offers, href }) {
  const rows = PLAN_ROWS.map(([label, pattern]) => {
    const lowest = offers.filter((item) => pattern.test(item.name)).sort((a, b) => a.firstPaymentAmountTotal - b.firstPaymentAmountTotal)[0];
    return lowest ? { label, lowest } : null;
  }).filter(Boolean);
  return <section className="ny-home" aria-labelledby="ny-home-title">
    <div className="ny-home-inner">
      <div className="ny-home-copy">
        <h2 id="ny-home-title">New Year,<br />New You</h2>
        <p>New members get {NEW_YEAR_PERCENT_OFF}% off the first month of any membership through {NEW_YEAR_LAST_DAY}.</p>
        <a className="ny-cta" href={href}>Choose a membership</a>
      </div>
      <ul className="ny-home-plans">
        {rows.map(({ label, lowest }) => <li key={label}><a href={href}>
          <span className="ny-plan-name">{label}</span>
          <span className="ny-plan-price"><strong>{money(lowest.firstPaymentAmountTotal)}</strong> first month</span>
          <span className="ny-plan-then">then {money(lowest.recurringPaymentAmountTotal)}/month, {lowest.commitmentMonths}-month commitment</span>
        </a></li>)}
      </ul>
    </div>
  </section>;
}

export function NewYearMembershipIntro({ signedOut }) {
  return <div className="ny-lead">
    <h2>New Year, New You: {NEW_YEAR_PERCENT_OFF}% off your first month</h2>
    <p>For new members, on any membership, through {NEW_YEAR_LAST_DAY}. The prices below already include it.</p>
    {signedOut ? <p>New to Cave? You can buy with just your name, email and phone.</p> : null}
    <p className="ny-terms">You qualify if you have no active, paused or upcoming Cave membership, so past members are welcome. Regular pricing starts in month two. Not combinable with other offers.</p>
  </div>;
}
