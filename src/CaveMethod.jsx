import React from "react";
import sections from "./reformerContent.json";
const images = import.meta.glob("../assets/reformer-*.jpg", { eager: true, query: "?url", import: "default" });
// Weights come from the studio's "Know Your Springs" graphic (Hala, 2026-12-29).
const SPRINGS = [
  { name: "Silver", pounds: 4, color: "#b9bbbd" },
  { name: "White", pounds: 6, color: "#ffffff" },
  { name: "Grey", pounds: 8, color: "#85878a" },
  { name: "Black", pounds: 22, color: "#161616" },
  { name: "Blue", pounds: 88, color: "#1746c4" }
];

function SpringsGuide() {
  return <section className="reformer-springs" aria-labelledby="springs-title">
    <h2 id="springs-title">Know your springs.</h2>
    <p>A simple guide to reformer resistance</p>
    <ul>{SPRINGS.map(spring => <li key={spring.name} style={{ "--spring": spring.color }}>
      <strong>{spring.name}</strong>
      <span>{spring.pounds} lbs</span>
      <div className="reformer-spring" aria-hidden="true">
        <svg viewBox="0 0 60 84"><circle className="spring-edge" cx="30" cy="28" r="21" /><circle className="spring-ring" cx="30" cy="28" r="21" /><rect className="spring-hook" x="26" y="45" width="8" height="18" rx="4" /><rect className="spring-collar" x="11" y="59" width="38" height="25" rx="4" /></svg>
        <i />
      </div>
    </li>)}</ul>
  </section>;
}

export default function CaveMethod() {
  return <div className="reformer-page">
    <section className="reformer-hero"><p className="reformer-kicker">The Cave Method</p><h1>Get to know our<br />reformer.</h1><p>Every Cave class is built on one machine. Here is every part of our customized Cave reformer so you can walk in on day one knowing exactly where to step, what to hold, and what each strap is for.</p></section>
    {sections.map(section => <section className="reformer-section" key={section.image}>
      <img src={images[`../assets/${section.image}`]} alt={section.alt} loading="lazy" />
      <div><p className="reformer-kicker">{section.eyebrow}</p><h2>{section.title}</h2><dl>{section.terms.map(term => <div key={term.title}><dt>{term.title}</dt><dd>{term.body}</dd></div>)}</dl></div>
    </section>)}
    <SpringsGuide />
    <section className="reformer-outro"><h2>Ready to meet it in person?</h2><p>Arrive 10 minutes early for your first class and your instructor will help you get comfortable on the reformer.</p><a className="pill-button black" href="/newbie">See the new client offer</a> <a className="pill-button" href="/schedule">View the schedule</a></section>
  </div>;
}
