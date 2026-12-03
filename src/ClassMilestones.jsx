import React, { useEffect, useRef, useState } from "react";
import { ordinal } from "./milestones.js";
import "./classMilestones.css";

const CONFETTI_COLORS = ["#f6dc8c", "#e9c46a", "#fbfbfa", "#71c7a7", "#b8892b"];
const CONFETTI_PIECES = Array.from({ length: 42 }, (_, index) => {
  const seed = Math.sin(index * 12.9898) * 43758.5453;
  const rand = seed - Math.floor(seed);
  return {
    left: `${(index * 37 + rand * 20) % 100}%`,
    delay: `${(index % 7) * 70 + rand * 120}ms`,
    drift: `${Math.round((rand - 0.5) * 160)}px`,
    spin: `${Math.round(rand * 720 + 360)}deg`,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    wide: index % 3 === 0
  };
});

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function formatDay(isoDate, withYear = true) {
  if (!isoDate) return "";
  const date = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {})
  });
}

function formatBooking(start) {
  if (!start) return "";
  const date = new Date(`${start.slice(0, 10)}T12:00:00Z`);
  const day = date.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  const [hour, minute] = start.slice(11, 16).split(":").map(Number);
  if (!Number.isFinite(hour)) return day;
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${day} at ${displayHour}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${suffix}`;
}

function useInView(ref, readyKey) {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || inView) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setInView(true);
        observer.disconnect();
      }
    }, { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, inView, readyKey]);

  return inView;
}

function useCountUp(target, active) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    if (prefersReducedMotion() || target <= 0) {
      setValue(target);
      return undefined;
    }
    let frame;
    const started = performance.now();
    const duration = Math.min(2200, 900 + target * 12);
    const tick = (time) => {
      const t = Math.min(1, (time - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, active]);

  return value;
}

function celebrationKey(clientKey, milestone) {
  return `cave-milestone-celebrated:${clientKey || "me"}:${milestone}`;
}

function shouldCelebrate(clientKey, milestone) {
  try {
    return window.localStorage.getItem(celebrationKey(clientKey, milestone)) !== "1";
  } catch (_) {
    return true;
  }
}

function markCelebrated(clientKey, milestone) {
  try {
    window.localStorage.setItem(celebrationKey(clientKey, milestone), "1");
  } catch (_) {}
}

function Confetti() {
  return (
    <div className="cm-confetti" aria-hidden="true">
      {CONFETTI_PIECES.map((piece, index) => (
        <span
          key={index}
          className={piece.wide ? "is-wide" : undefined}
          style={{
            left: piece.left,
            background: piece.color,
            animationDelay: piece.delay,
            "--cm-drift": piece.drift,
            "--cm-spin": piece.spin
          }}
        />
      ))}
    </div>
  );
}

function headline(data) {
  if (data.completedCount === 0) return `Your first milestone is ${data.nextMilestone} classes. It starts with class one.`;
  if (data.classesToNext === 1) return `One more class to hit ${data.nextMilestone}.`;
  return `${data.classesToNext} classes to go until ${data.nextMilestone}.`;
}

export default function ClassMilestones({ state, clientKey, scheduleHref }) {
  const sectionRef = useRef(null);
  const inView = useInView(sectionRef, state?.status);
  const data = state?.data;
  const count = useCountUp(data?.completedCount || 0, inView && Boolean(data));
  const [confetti, setConfetti] = useState(false);
  const recent = data?.recentMilestone;

  useEffect(() => {
    if (!inView || !recent || prefersReducedMotion()) return undefined;
    if (!shouldCelebrate(clientKey, recent.milestone)) return undefined;
    markCelebrated(clientKey, recent.milestone);
    const start = setTimeout(() => setConfetti(true), 900);
    const stop = setTimeout(() => setConfetti(false), 5200);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, [inView, recent, clientKey]);

  if (!state || state.status === "hidden") return null;

  if (state.status === "loading") {
    return (
      <section className="cm-section is-loading" aria-busy="true" aria-label="Your class milestones">
        <p className="kicker cm-kicker">Your Milestones</p>
        <div className="cm-skeleton cm-skeleton-count" />
        <div className="cm-bar"><div className="cm-bar-track"><div className="cm-skeleton cm-skeleton-bar" /></div></div>
      </section>
    );
  }

  if (state.status === "error" || !data) {
    return (
      <section className="cm-section" aria-label="Your class milestones">
        <p className="kicker cm-kicker">Your Milestones</p>
        <p className="cm-sub">Your class count isn't available right now. Check back in a few minutes.</p>
      </section>
    );
  }

  const percent = Math.round(data.progress * 100);
  const fillWidth = inView ? `${Math.max(percent, data.completedCount > 0 ? 2 : 0)}%` : "0%";
  const booked = data.nextMilestoneBooking;

  return (
    <section
      ref={sectionRef}
      className={`cm-section${inView ? " is-in-view" : ""}${recent ? " has-recent" : ""}`}
      aria-label="Your class milestones"
    >
      {confetti && <Confetti />}
      <div className="cm-glow" aria-hidden="true" />

      <div className="cm-head">
        <div className="cm-head-copy">
          <p className="kicker cm-kicker">Your Milestones</p>
          <div className="cm-count" aria-live="polite">
            <span className="cm-count-num">{count}</span>
            <span className="cm-count-label">{data.completedCount === 1 ? "class taken" : "classes taken"}</span>
          </div>
          <p className="cm-headline">{headline(data)}</p>
          {booked && (
            <p className="cm-booked">
              Your {ordinal(data.nextMilestone)} class is booked for {formatBooking(booked.start)}
              {booked.className ? `, ${booked.className}` : ""}.
            </p>
          )}
          {data.firstClassDate && <p className="cm-since">Since your first class on {formatDay(data.firstClassDate)}</p>}
        </div>

        <div className="cm-ring" style={{ "--cm-p": inView ? data.progress : 0 }} role="img" aria-label={`${percent}% of the way to ${data.nextMilestone} classes`}>
          <div className="cm-ring-inner">
            <span className="cm-ring-value">{data.nextMilestone}</span>
            <span className="cm-ring-label">next goal</span>
          </div>
        </div>
      </div>

      {recent && (
        <div className="cm-banner" role="status">
          <span className="cm-banner-medal" aria-hidden="true">{recent.milestone}</span>
          <div>
            <strong>You hit {recent.milestone} classes!</strong>
            <span>Reached on {formatDay(recent.date)}. The whole studio is cheering for you.</span>
          </div>
        </div>
      )}

      <div className="cm-bar">
        <div className="cm-bar-labels">
          <span>{data.previousMilestone}</span>
          <span>{data.nextMilestone}</span>
        </div>
        <div
          className="cm-bar-track"
          role="progressbar"
          aria-valuemin={data.previousMilestone}
          aria-valuemax={data.nextMilestone}
          aria-valuenow={data.completedCount}
          aria-label={`Classes toward ${data.nextMilestone}`}
        >
          <div className="cm-bar-fill" style={{ width: fillWidth }}>
            <span className="cm-bar-tip" />
          </div>
        </div>
      </div>

      <ol className="cm-ladder">
        {data.ladder.map((step, index) => {
          const isNext = step.milestone === data.nextMilestone;
          const stateClass = step.reached ? "is-reached" : isNext ? "is-next" : "is-locked";
          const segmentFilled = index > 0 && (step.reached || isNext);
          return (
            <li
              key={step.milestone}
              className={`cm-step ${stateClass}${segmentFilled ? " segment-filled" : ""}`}
              style={{ "--cm-i": index, ...(isNext ? { "--cm-seg": data.progress } : {}) }}
            >
              <span className="cm-medal" style={isNext ? { "--cm-p": inView ? data.progress : 0 } : undefined}>
                <span className="cm-medal-face">{step.milestone}</span>
              </span>
              <span className="cm-step-label">
                {step.reached
                  ? step.date ? formatDay(step.date) : "Reached"
                  : isNext
                    ? `${data.classesToNext} to go`
                    : `${step.milestone} classes`}
              </span>
            </li>
          );
        })}
        <li className="cm-step cm-step-more" style={{ "--cm-i": data.ladder.length }} aria-label="Milestones keep going every 50 classes">
          <span className="cm-medal">
            <span className="cm-medal-face" aria-hidden="true">
              <span className="cm-more-dots"><i /><i /><i /></span>
            </span>
          </span>
          <span className="cm-step-label">And beyond</span>
        </li>
      </ol>

      {data.completedCount === 0 && scheduleHref && (
        <a className="pill-button cm-cta" href={scheduleHref}>Book a Class</a>
      )}
    </section>
  );
}
