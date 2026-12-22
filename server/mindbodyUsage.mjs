import { AsyncLocalStorage } from "node:async_hooks";
import { frontDeskStoreConfig } from "./frontDeskStore.mjs";

// Counts every billed Mindbody Public API call by the website route that made
// it, so the daily total on Mindbody's usage page can be split by cause.
// Counts are added to Supabase (mindbody_api_usage, one row per hour, route,
// endpoint and caller) after each request; nothing personal is stored.
const requestContext = new AsyncLocalStorage();
const RPC = "record_mindbody_api_usage";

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
  console.log(`[mindbody-usage] ${context.route} ${context.caller} calls=${total} ${rows.map((row) => `${row.endpoint}x${row.calls}`).join(" ")}`);
  const config = deps.config === undefined ? frontDeskStoreConfig() : deps.config;
  if (!config) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    await (deps.fetch || fetch)(`${config.url}/rest/v1/rpc/${RPC}`, {
      method: "POST",
      headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ rows }),
      signal: controller.signal
    });
  } catch (error) {
    console.warn("[mindbody-usage] could not save counts:", error?.message || error);
  } finally {
    clearTimeout(timer);
  }
}

export const __test = { flushMindbodyUsage, requestContext };
