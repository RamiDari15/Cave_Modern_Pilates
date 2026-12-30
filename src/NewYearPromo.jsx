import React from "react";
import { NEW_YEAR_LAST_DAY, NEW_YEAR_PERCENT_OFF, hasNewYearOffer } from "./promotionWindows";
import newYearPhoto from "../assets/new-year-2027.webp";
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

const PLAN_ROWS = [["4 classes", "a month", /\b4\s*class/i], ["8 classes", "a month", /\b8\s*class/i], ["Unlimited", "classes", /unlimited/i]];

export function NewYearHomeBand({ offers, href }) {
  const terms = [...new Set(offers.map((item) => item.commitmentMonths))].sort((a, b) => a - b);
  const rows = PLAN_ROWS.map(([label, detail, pattern]) => {
    const plans = offers.filter((item) => pattern.test(item.name));
    return plans.length ? { label, detail, plans } : null;
  }).filter(Boolean);
  return <section className="ny-home" aria-labelledby="ny-home-title">
    <a className="ny-home-photo" href={href} tabIndex={-1} aria-hidden="true"><img src={newYearPhoto} alt="" width="1100" height="1650" loading="lazy" decoding="async" /></a>
    <div className="ny-home-copy">
      <h2 id="ny-home-title">New Year, <br />New You</h2>
      <p className="ny-home-offer">{NEW_YEAR_PERCENT_OFF}% off your first month</p>
      <p className="ny-home-who">For new members, and past members coming back, on any 3 or 12-month membership through {NEW_YEAR_LAST_DAY}.</p>
      <table className="ny-home-plans">
        <thead><tr><th scope="col">First month</th>{terms.map((months) => <th scope="col" key={months}>{months}-month plan</th>)}</tr></thead>
        <tbody>{rows.map(({ label, detail, plans }) => <tr key={label}>
          <th scope="row">{label}<span>{detail}</span></th>
          {terms.map((months) => {
            const plan = plans.find((item) => item.commitmentMonths === months);
            return <td key={months}>{plan ? <>{money(plan.firstPaymentAmountTotal)}<span>then {money(plan.recurringPaymentAmountTotal)}/month</span></> : null}</td>;
          })}
        </tr>)}</tbody>
      </table>
      <a className="ny-cta" href={href}>Choose a membership</a>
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
