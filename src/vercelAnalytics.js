// Vercel Web Analytics: cookieless counts of visitors, page views, top pages,
// referrers, UTM campaigns, countries and devices. The script is served from
// the site's own /_vercel/insights path once Web Analytics is enabled on the
// Vercel project; production builds only.

import { inject } from "@vercel/analytics";

// Send only origin + path (plus utm_* campaign tags) so sign-in codes,
// emails or any other query values never leave the site.
export function stripAnalyticsUrl(url) {
  try {
    const parsed = new URL(url);
    const kept = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      if (/^utm_[a-z_]+$/i.test(key)) kept.append(key, value);
    });
    const query = kept.toString();
    return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ""}`;
  } catch {
    return String(url || "").split(/[?#]/)[0];
  }
}

export function scrubAnalyticsEvent(event) {
  return event ? { ...event, url: stripAnalyticsUrl(event.url) } : event;
}

let started = false;

export function startVercelAnalytics({ production = Boolean(import.meta.env?.PROD), injectFn = inject } = {}) {
  if (started || typeof window === "undefined" || !production) return false;
  started = true;
  try {
    injectFn({ mode: "production", beforeSend: scrubAnalyticsEvent });
  } catch {}
  return true;
}
