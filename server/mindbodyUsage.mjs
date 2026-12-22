import { AsyncLocalStorage } from "node:async_hooks";

// Counts every billed Mindbody Public API call by the website route that made
// it, so the daily total on Mindbody's usage page can be split by cause.
// Each request that made calls logs one "[mindbody-usage]" line in the Vercel
// function logs (Rami chose logs only, 2026-12-22); nothing personal is logged.
const requestContext = new AsyncLocalStorage();

export function callerKind(request) {
  if (request?.headers?.["x-vercel-cron"] || /vercel-cron/i.test(String(request?.headers?.["user-agent"] || ""))) return "cron";
  const agent = String(request?.headers?.["user-agent"] || "");
  if (!agent) return "unknown";
  if (/bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(agent)) return "bot";
  if (/okhttp|cfnetwork|dart|expo|reactnative|react-native|alamofire|darwin/i.test(agent)) return "app";
  if (/mozilla/i.test(agent)) return "browser";
  return "other";
}

export function runWithMindbodyUsage(route, caller, fn) {
  const context = { route, caller, counts: new Map() };
  return requestContext.run(context, async () => {
    try {
      return await fn();
    } finally {
      await flushMindbodyUsage(context);
    }
  });
}

// Mindbody path without query string, e.g. "/class/classes".
export function recordMindbodyCall(path) {
  const context = requestContext.getStore();
  if (!context) return;
  const endpoint = String(path || "").split("?")[0] || "unknown";
  context.counts.set(endpoint, (context.counts.get(endpoint) || 0) + 1);
}

export function usageRows(context, now = new Date()) {
  const hour = new Date(now);
  hour.setUTCMinutes(0, 0, 0);
  return [...context.counts].map(([endpoint, calls]) => ({
    hour: hour.toISOString(),
    route: context.route,
    endpoint,
    caller: context.caller,
    calls
  }));
}

async function flushMindbodyUsage(context, deps = {}) {
  if (!context.counts.size) return;
  const rows = usageRows(context);
  const total = rows.reduce((sum, row) => sum + row.calls, 0);
  (deps.log || console.log)(`[mindbody-usage] ${context.route} ${context.caller} calls=${total} ${rows.map((row) => `${row.endpoint}x${row.calls}`).join(" ")}`);
}

export const __test = { flushMindbodyUsage, requestContext };
