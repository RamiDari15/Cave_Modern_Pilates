import { classKind, scoreVisits } from "../src/challengeScoring.js";
import { createHash } from "node:crypto";
import { isCancelledVisit } from "../src/bookingGuard.js";
import { LEADERBOARD, leaderboardName } from "../src/leaderboardConfig.js";
import { studioLocalNow } from "./frontDesk.mjs";
import { challengeResultsStore } from "./challengeResultsStore.mjs";

// Completed Mindbody attendance powers two separate challenges: an open
// reformer-class Countdown and the members-only daily-capped points board.
// Only first name and last initial leave the server. Shared bounded caches
// and single-flight refreshes prevent duplicate provider request bursts.

const MINDBODY_CONCURRENCY = 4;
// Expire just before the browser poll so network timing cannot reuse a full cycle.
const TODAY_ROSTER_TTL_MS = 3 * 60 * 1000 - 10 * 1000;
// Mindbody bills every call past 1,000 a day, and rebuilding every roster
// every 15 minutes was most of Cave's Nov-Dec 2026 bill. A roster only
// changes much while its class is fresh, so it is re-read every 3 minutes
// until 2 hours after the class ends, then every 30 minutes for the rest of
// that studio day, then every 6 hours (Rami, 2026-12-08). The final board
// re-reads every roster once before it is locked.
const RECENT_CLASS_WINDOW_MS = 2 * 60 * 60 * 1000;
const SAME_DAY_ROSTER_TTL_MS = 30 * 60 * 1000;
const PAST_ROSTER_TTL_MS = 6 * 60 * 60 * 1000;
// Names and Mindbody Active status rarely change; the real membership check
// below has its own 30-minute cache.
const PROFILE_TTL_MS = 60 * 60 * 1000;
// IDs the batched name lookup could not resolve. The full client-list scan
// (up to 25 calls) runs for them at most once per 6 hours.
const UNRESOLVED_NAME_TTL_MS = 6 * 60 * 60 * 1000;
// A signed-in visitor's own rank may come from a board up to 5 minutes old,
// so ?mine=1 (which the CDN cannot cache) never forces a rebuild by itself.
const PERSONAL_RANK_MAX_AGE_MS = 5 * 60 * 1000;
const RESULT_TTL_MS = TODAY_ROSTER_TTL_MS;
const MAX_LEADERS = 50;
const PREVIEW_DAYS = 14;
// /challenge?practice=1 was a staff practice run before launch: the real
// scoring applied to the last 30 days of real classes. After the start it
// shows the real board.
const PRACTICE_DAYS = 30;

const rosterCache = new Map();
const profileCache = new Map();
const unresolvedNames = new Map();
// clientId -> { member, plans, expiresAt } from Mindbody's active memberships.
const membershipCache = new Map();
const MEMBERSHIP_TTL_MS = 30 * 60 * 1000;
// Mindbody marks intro-pass clients "Active" too. Rami decided (2026-12-03)
// that only a real membership counts for the member leaderboard, so intro,
// newbie and trial plans are ignored here. They still count for the Countdown.
const NOT_A_MEMBERSHIP = /\b(intro|newbie|new\s*client|first\s*time|starter|trial)\b/i;
// Keyed by status so the practice board and the real board never share a result.
const resultCache = new Map();
const inFlight = new Map();
// The locked final standings once loaded, so Supabase is read once per instance.
let lockedFinal = null;

// Mindbody's Client.Status is the membership status ("Active", "Non-Member",
// "Expired", ...). MembershipStatus is only checked as a fallback.
function isMemberClient(client) {
  return [client?.Status, client?.MembershipStatus].some((value) => String(value || "").trim().toLowerCase() === "active");
}

export function resetLeaderboardCaches() {
  rosterCache.clear();
  profileCache.clear();
  unresolvedNames.clear();
  membershipCache.clear();
  resultCache.clear();
  inFlight.clear();
  lockedFinal = null;
}

function requestedMode(url) {
  if (url.searchParams.get("practice") === "1") return "practice";
  if (url.searchParams.get("preview") === "1") return "preview";
  return "";
}

export async function handleLeaderboardRequest(request, response, url, deps) {
  if (url.pathname !== "/api/leaderboard") return false;

  if (request.method !== "GET") {
    sendLeaderboardJson(response, 405, { error: "Method not allowed." }, "no-store");
    return true;
  }

  const wantsAudit = url.searchParams.get("audit") === "1";
  if (wantsAudit && !(deps.hasStaffSession && deps.hasStaffSession(request))) {
    sendLeaderboardJson(response, 401, { error: "Unlock the front desk page first to see the staff breakdown." }, "private, no-store");
    return true;
  }

  // After the final day the page keeps showing the locked final standings,
  // because staff still use it to hand out the prizes (Hala via Rami,
  // 2026-12-24). It only reads the saved copy and never calls Mindbody, and
  // there is no personal progress (that would need a session lookup).
  const mode = requestedMode(url);
  const now = deps.studioNow ? deps.studioNow() : studioLocalNow();
  if (leaderboardStatus(now) === "closed" && !wantsAudit) {
    const saved = url.searchParams.get("mine") === "1" ? null : await savedFinalSnapshot(deps);
    if (!saved) {
      sendLeaderboardJson(response, 410, { status: "closed", error: "The challenge has ended." }, "public, max-age=0, s-maxage=3600");
      return true;
    }
    const { rankings, countdown, audit, ...publicResult } = saved;
    sendLeaderboardJson(response, 200, { ...publicResult, status: "final" }, CLOSED_FINAL_CACHE_CONTROL);
    return true;
  }

  try {
    const mine = url.searchParams.get("mine") === "1";
    const result = await leaderboardSnapshot(deps, mode, mine ? { maxAgeMs: PERSONAL_RANK_MAX_AGE_MS } : {});
    const { rankings = result.leaders, countdown = [], audit = null, ...publicResult } = result;
    if (wantsAudit) {
      const report = { ...publicResult, leaders: undefined, clients: audit?.clients || [], unscoredClasses: audit?.unscoredClasses || [] };
      if (url.searchParams.get("format") === "csv") {
        response.statusCode = 200;
        response.setHeader("Content-Type", "text/csv; charset=utf-8");
        response.setHeader("Content-Disposition", `attachment; filename="leaderboard-${result.windowFrom}-to-${result.windowTo}.csv"`);
        response.setHeader("Cache-Control", "private, no-store");
        response.setHeader("X-Robots-Tag", "noindex, nofollow");
        response.end(auditCsv(report.clients));
      } else {
        sendLeaderboardJson(response, 200, report, "private, no-store");
      }
      return true;
    }
    if (mine) {
      const clientId = await deps.currentClientId(request);
      const yourRank = clientId ? rankings.find((row) => row.key === publicKey(String(clientId))) || { position: null, classes: 0 } : null;
      sendLeaderboardJson(response, 200, { signedIn: Boolean(clientId), yourRank, countdown: clientId ? countdown.find(row=>row.key===publicKey(String(clientId))) || {completed:0,qualified:false} : null }, "private, no-store");
      return true;
    }
    sendLeaderboardJson(response, 200, publicResult, result.status === "upcoming" ? "no-store" : result.status === "final" ? FINAL_CACHE_CONTROL : publicCacheControl(result));
  } catch (error) {
    logLeaderboardError("request failed", error);
    sendLeaderboardJson(response, 502, { error: "The leaderboard could not reach the class schedule. Try again in a minute." }, "no-store");
  }

  return true;
}

// The CDN keeps a snapshot fresh only for what is left of its 3-minute life,
// so a fresh copy is never older than the server's own cache. After that the
// CDN answers at once with the last snapshot and rebuilds it in the
// background (stale-while-revalidate), instead of making the visitor wait
// for every class roster to be fetched from Mindbody again. The page reads
// the snapshot's age and fetches again within seconds when it was handed an
// older copy, so the board on screen catches up right away (Rami, 2026-12-07).
export const EDGE_STALE_SECONDS = 60 * 60;

// Final standings are locked, so the CDN may keep them longer.
// After the challenge closes nothing can change, so the CDN keeps them for a day.
const CLOSED_FINAL_CACHE_CONTROL = `public, max-age=0, s-maxage=${24 * 60 * 60}, stale-while-revalidate=${7 * 24 * 60 * 60}, stale-if-error=${7 * 24 * 60 * 60}`;
const FINAL_CACHE_CONTROL = `public, max-age=0, s-maxage=300, stale-while-revalidate=${60 * 60}, stale-if-error=${60 * 60}`;

export function publicCacheControl(result, nowMs = Date.now()) {
  // Do not add a fresh CDN lifetime to an already-aged server snapshot.
  const ageSeconds = Math.max(0, (nowMs - Date.parse(result.updatedAt)) / 1000);
  const edgeSeconds = Math.max(1, Math.floor(RESULT_TTL_MS / 1000 - ageSeconds));
  return `public, max-age=0, s-maxage=${edgeSeconds}, stale-while-revalidate=${EDGE_STALE_SECONDS}, stale-if-error=${EDGE_STALE_SECONDS}`;
}

function sendLeaderboardJson(response, status, payload, cacheControl) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", cacheControl);
  response.setHeader("X-Robots-Tag", "noindex, nofollow");
  response.end(JSON.stringify(payload));
}

export function leaderboardStatus(now) {
  if (now < `${LEADERBOARD.startDate}T00:00:00`) return "upcoming";
  // Final standings stay up for the whole day after the final day, then the
  // challenge is closed and leaves the public site.
  if (now >= `${addDays(LEADERBOARD.endDate, 2)}T00:00:00`) return "closed";
  if (now > `${LEADERBOARD.endDate}T23:59:59`) return "final";
  return "live";
}

export function challengeId() {
  return `${LEADERBOARD.startDate}_${LEADERBOARD.endDate}`;
}

// The dates whose classes count. The "preview" phase is a dress rehearsal for
// before launch: the real board, scored on the last two weeks of real classes.
export function leaderboardWindow(status, now = "") {
  if (status === "practice") return { from: addDays(now.slice(0, 10), -(PRACTICE_DAYS - 1)), to: now.slice(0, 10) };
  if (status === "preview") return { from: addDays(now.slice(0, 10), -(PREVIEW_DAYS - 1)), to: now.slice(0, 10) };
  return { from: LEADERBOARD.startDate, to: LEADERBOARD.endDate };
}

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function baseResult(now, status) {
  const window = leaderboardWindow(status, now);
  return {
    title: LEADERBOARD.title,
    startDate: LEADERBOARD.startDate,
    endDate: LEADERBOARD.endDate,
    windowFrom: window.from,
    windowTo: window.to,
    status,
    studioNow: now,
    updatedAt: new Date().toISOString(),
    participants: 0,
    totalClasses: 0,
    classesHeld: 0,
    leaders: []
  };
}

async function leaderboardSnapshot(deps, mode = "", options = {}) {
  const now = deps.studioNow ? deps.studioNow() : studioLocalNow();
  const phase = leaderboardStatus(now);
  // The practice and preview boards are pre-launch rehearsals only. Once the
  // challenge starts, ?practice=1 shows the real board (the 30-day practice
  // board cost ~139 billed Mindbody calls per refresh; Rami, 2026-12-08).
  const status = phase === "upcoming" && mode === "practice" ? "practice" : phase === "upcoming" && mode === "preview" ? "preview" : phase === "closed" ? "final" : phase;

  if (status === "upcoming") return baseResult(now, status);
  if (status === "final") return lockedFinalSnapshot(now, deps);
  return cachedBuild(now, status, deps, options);
}

// Once the challenge ends, the first final board is saved and served from
// then on, so the winners cannot change afterward (a membership ending, or a
// visit edited in Mindbody). Rami asked for this 2026-12-07. If storage is
// unavailable the board is rebuilt as before and the failure is logged.
// The saved final standings only, with no Mindbody fallback.
async function savedFinalSnapshot(deps) {
  if (lockedFinal) return lockedFinal;
  const store = deps.finalResultsStore !== undefined ? deps.finalResultsStore : challengeResultsStore();
  if (!store) return null;
  try {
    const saved = await store.read(challengeId());
    return saved ? (lockedFinal = saved) : null;
  } catch (error) {
    logLeaderboardError("reading locked final results", error);
    return null;
  }
}

async function lockedFinalSnapshot(now, deps) {
  if (lockedFinal) return lockedFinal;
  const store = deps.finalResultsStore !== undefined ? deps.finalResultsStore : challengeResultsStore();
  const id = challengeId();
  if (store) {
    try {
      const saved = await store.read(id);
      if (saved) return (lockedFinal = saved);
    } catch (error) {
      logLeaderboardError("reading locked final results", error);
      return cachedBuild(now, "final", deps);
    }
  }
  const built = await cachedBuild(now, "final", deps);
  if (!store) return built;
  try {
    await store.lock(id, { ...built, locked: true, lockedAt: new Date().toISOString() });
    // Another server instance may have locked first; its copy wins.
    const saved = await store.read(id);
    if (saved) return (lockedFinal = saved);
  } catch (error) {
    logLeaderboardError("locking final results", error);
  }
  return built;
}

async function cachedBuild(now, status, deps, { maxAgeMs = 0 } = {}) {
  // A cached result from another phase is never reused.
  const cached = resultCache.get(status);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (cached && maxAgeMs && Date.now() - cached.builtAt <= maxAgeMs) return cached.value;
  if (!inFlight.has(status)) {
    const promise = buildLeaderboard(now, status, deps)
      .then((value) => {
        resultCache.set(status, { value, builtAt: Date.now(), expiresAt: Date.now() + RESULT_TTL_MS });
        return value;
      })
      .finally(() => {
        if (inFlight.get(status) === promise) inFlight.delete(status);
      });
    inFlight.set(status, promise);
  }
  return inFlight.get(status);
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

// Mindbody throttles bursts, so retry a failed call a couple of times before
// giving up on it.
async function withRetry(task, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      const status = Number(error?.status || error?.statusCode || 0);
      if (status && status < 500 && status !== 429 && status !== 408) break;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError;
}

function logLeaderboardError(label, error) {
  console.error(`[leaderboard] ${label}:`, error?.status || error?.statusCode || "", error?.message || error);
}

async function pagedList(deps, path, params, key, token, maxItems = 2000) {
  const items = [];
  const limit = 200;
  let offset = 0;
  while (offset < maxItems) {
    const data = await withRetry(() =>
      deps.bookingRequest(path, {
        token,
        params: { ...params, "request.limit": String(limit), "request.offset": String(offset) }
      })
    );
    const page = deps.firstListByKey(data, key);
    if (!page.length) break;
    items.push(...page);
    offset += page.length;
    const total = Number(data?.PaginationResponse?.TotalResults);
    if ((Number.isFinite(total) && offset >= total) || page.length < limit) break;
  }
  return items;
}

function localTimestamp(value) {
  return String(value || "").slice(0, 19);
}

function countsAsTaken(visit) {
  return visit && typeof visit === "object" && !isCancelledVisit(visit) && visit.Missed !== true;
}

function visitClientId(visit) {
  return String(visit?.ClientId || visit?.Client?.Id || "");
}

export function rosterTtlMs(classItem, now, nowMs = Date.now()) {
  // now and class times are studio-local "YYYY-MM-DDTHH:MM:SS" strings.
  const endedMs = Date.parse(`${now}Z`) - Date.parse(`${classItem.end || classItem.start}Z`);
  if (!(endedMs >= RECENT_CLASS_WINDOW_MS)) return TODAY_ROSTER_TTL_MS;
  return classItem.start.slice(0, 10) === now.slice(0, 10) ? SAME_DAY_ROSTER_TTL_MS : PAST_ROSTER_TTL_MS;
}

async function classRoster(classItem, now, token, deps, { fresh = false } = {}) {
  const cached = rosterCache.get(classItem.classId);
  if (!fresh && cached && cached.expiresAt > Date.now()) return cached.visits;

  let data;
  try {
    data = await withRetry(() => deps.bookingRequest("/class/classvisits", { token, params: { "request.classID": classItem.classId } }));
  } catch (error) {
    // One unreachable roster shouldn't take the whole board down. Skip it
    // without caching so the next refresh tries again.
    logLeaderboardError(`roster for class ${classItem.classId}`, error);
    return [];
  }
  const visitClass = data?.Class || data?.Classes?.[0] || {};
  const visits = Array.isArray(visitClass.Visits) ? visitClass.Visits : Array.isArray(data?.Visits) ? data.Visits : [];
  // Rosters often include the client names directly. Use them before a
  // separate lookup, and support both Mindbody ID representations.
  const clients = [...(visitClass.Clients || []), ...visits.map((visit) => visit.Client).filter(Boolean)];
  for (const client of clients) {
    if (!client.FirstName || (client.Status == null && client.MembershipStatus == null)) continue;
    for (const id of [client.Id, client.UniqueId]) {
      if (id != null) profileCache.set(String(id), { name: leaderboardName(client.FirstName, client.LastName), fullName: fullName(client), member: isMemberClient(client), expiresAt: Date.now() + PROFILE_TTL_MS });
    }
  }
  const rows = visits.map(visit => ({clientId: visitClientId(visit), cancelled: isCancelledVisit(visit), lateCancelled: visit.LateCancelled === true || /late/i.test(String(visit.Status || visit.VisitStatus || "")), missed: visit.Missed === true || /no.?show|missed/i.test(String(visit.Status || visit.VisitStatus || "")), completed: true})).filter(visit => visit.clientId);
  const unique = [...new Map(rows.map(row => [row.clientId,row])).values()];
  const ttl = rosterTtlMs(classItem, now);
  rosterCache.set(classItem.classId, { visits: unique, expiresAt: Date.now() + ttl });
  return unique;
}

async function clientNames(clientIds, token, deps) {
  const names = new Map();
  const missing = [];
  for (const id of clientIds) {
    const cached = profileCache.get(id);
    if (cached && cached.expiresAt > Date.now()) names.set(id, cached.name);
    else missing.push(id);
  }

  const chunks = [];
  for (let i = 0; i < missing.length; i += 50) chunks.push(missing.slice(i, i + 50));
  await mapLimit(chunks, 2, async (chunk) => {
    let data;
    try {
      data = await withRetry(() =>
        deps.bookingRequest("/client/clients", {
          token,
          params: { "request.clientIds": chunk, "request.limit": "200" }
        })
      );
    } catch (error) {
      logLeaderboardError("client names", error);
      return;
    }
    for (const client of deps.firstListByKey(data, "Clients")) {
      const id = String(client?.Id || "");
      if (!id) continue;
      const name = leaderboardName(client.FirstName, client.LastName);
      if (!client.FirstName) continue;
      for (const alias of [id, client.UniqueId].filter((value) => value != null)) {
        names.set(String(alias), name);
        profileCache.set(String(alias), { name, fullName: fullName(client), member: isMemberClient(client), expiresAt: Date.now() + PROFILE_TTL_MS });
      }
    }
  });

  // Some Mindbody sites do not return matches for the batched ID filter.
  // Resolve remaining IDs from a bounded, paginated client list instead.
  const unresolved = clientIds.filter((id) => !names.has(id));
  const scanNeeded = unresolved.some((id) => !(unresolvedNames.get(id) > Date.now()));
  if (scanNeeded) {
    const clients = await pagedList(deps, "/client/clients", {}, "Clients", token, 5000);
    for (const client of clients) {
      if (!client?.FirstName) continue;
      const name = leaderboardName(client.FirstName, client.LastName);
      for (const alias of [client.Id, client.UniqueId].filter((id) => id != null)) {
        const id = String(alias);
        profileCache.set(id, { name, fullName: fullName(client), member: isMemberClient(client), expiresAt: Date.now() + PROFILE_TTL_MS });
        if (clientIds.includes(id)) names.set(id, name);
      }
    }
    for (const id of unresolved) {
      if (!names.has(id)) unresolvedNames.set(id, Date.now() + UNRESOLVED_NAME_TTL_MS);
    }
  }
  return names;
}

// Stable, non-reversible key per client so the page can animate rows without
// ever seeing a Mindbody client ID.
function publicKey(clientId) {
  return createHash("sha256").update(`cave-leaderboard:${process.env.SESSION_SECRET || ""}:${clientId}`).digest("hex").slice(0, 12);
}

export function rankLeaders(classesTaken, names) {
  // classesTaken: Map<clientId, string[]> of finished class start times.
  return [...classesTaken.entries()]
    .map(([clientId, starts]) => {
      const sorted = [...starts].sort();
      return {
        clientId,
        name: names.get(clientId) || "Cave client",
        classes: sorted.length,
        // Ties go to whoever reached that total first.
        reachedAt: sorted.at(-1) || ""
      };
    })
    .filter((row) => row.classes > 0)
    .sort((a, b) => b.classes - a.classes || a.reachedAt.localeCompare(b.reachedAt) || a.name.localeCompare(b.name))
    .map((row, index) => ({ position: index + 1, key: publicKey(row.clientId), name: row.name, classes: row.classes }));
}

async function buildLeaderboard(now, status, deps) {
  const token = await deps.getMindbodyActionToken("Class leaderboard");
  const today = now.slice(0, 10);
  const window = leaderboardWindow(status, now);
  const lastDay = today < window.to ? today : window.to;

  const rawClasses = await pagedList(
    deps,
    "/class/classes",
    {
      "request.startDateTime": `${window.from}T00:00:00`,
      "request.endDateTime": `${lastDay}T23:59:59`,
      "request.hideCanceledClasses": "true"
    },
    "Classes",
    token,
    2000
  );

  // A class earns its point once it has finished.
  const finished = rawClasses
    .filter((item) => item && typeof item === "object" && !item.IsCanceled && Number(item.Id) > 0)
    .map((item) => ({
      classId: Number(item.Id),
      start: localTimestamp(item.StartDateTime),
      end: localTimestamp(item.EndDateTime || item.StartDateTime),
      name: String(item.ClassDescription?.Name || item.Name || ""),
      kind: classKind(item.ClassDescription?.Name || item.Name)
    }))
    .filter((item) => item.start >= `${window.from}T00:00:00` && item.start <= `${window.to}T23:59:59` && item.end && item.end <= now);

  const uniqueClasses = [...new Map(finished.map((item) => [item.classId, item])).values()];
  // The final board is locked once, so it reads every roster fresh.
  const rosters = await mapLimit(uniqueClasses, MINDBODY_CONCURRENCY, (item) => classRoster(item, now, token, deps, { fresh: status === "final" }));

  const events = new Map();
  // Staff-only detail for checking the board against Mindbody.
  const lateCancels = new Map();
  const unscored = new Map();
  uniqueClasses.forEach((item,index) => {
    if (!item.kind) unscored.set(item.name, (unscored.get(item.name) || 0) + 1);
    for(const visit of rosters[index]) {
      if (visit.cancelled && visit.lateCancelled && item.kind) {
        if (!lateCancels.has(visit.clientId)) lateCancels.set(visit.clientId, []);
        lateCancels.get(visit.clientId).push({ start: item.start, className: item.name });
      }
      if (visit.cancelled || (!visit.completed && !visit.missed) || !item.kind) continue;
      if(!events.has(visit.clientId)) events.set(visit.clientId,[]);
      events.get(visit.clientId).push({...visit,kind:item.kind,start:item.end,classStart:item.start,className:item.name});
    }
  });
  const names = await clientNames([...new Set([...events.keys(), ...lateCancels.keys()])],token,deps);
  const progress = [...events].map(([id,visits]) => ({id,...scoreVisits(visits)}));
  const activeIds = progress.map(row => row.id).filter(id => profileCache.get(id)?.member);
  const memberships = await realMemberships(activeIds, token, deps);
  // Only members who are actually playing go on the public board: anyone at 0
  // (or below, from a no-show) stays off it, so the site never lists members
  // who have not taken a challenge class (Rami, 2026-12-05).
  const ranked = progress.filter(row => memberships.get(row.id)?.member && row.points > 0)
    .sort((a,b)=>b.points-a.points || a.reachedAt.localeCompare(b.reachedAt) || a.id.localeCompare(b.id))
    .map((row,index)=>({position:index+1,key:publicKey(row.id),name:names.get(row.id)||"Cave client",classes:row.points}));
  return {
    ...baseResult(now,status),
    participants: ranked.length,
    totalClasses: progress.reduce((sum,row)=>sum+row.reformerClasses,0),
    classesHeld: uniqueClasses.length,
    // Counts only, so staff can see on the public JSON whether the membership
    // check ran: Active in Mindbody, kept as real members, and failed lookups.
    memberCheck: { active: activeIds.length, members: activeIds.filter((id) => memberships.get(id)?.member).length, failed: activeIds.filter((id) => memberships.get(id)?.failed).length },
    countdown: progress.map(row=>({key:publicKey(row.id),completed:row.reformerClasses,qualified:row.qualified})),
    rankings: ranked,
    leaders: ranked.slice(0,MAX_LEADERS),
    audit: auditReport(events, lateCancels, unscored, progress, ranked, names, memberships)
  };
}

function fullName(client) {
  return [client?.FirstName, client?.LastName].map((part) => String(part || "").trim()).filter(Boolean).join(" ");
}

// Of the clients Mindbody marks "Active", keep those holding at least one
// active membership that is not an intro offer. A lookup that fails falls back
// to Mindbody's Active status (logged), and is not cached.
async function realMemberships(clientIds, token, deps) {
  const result = new Map();
  await mapLimit(clientIds, MINDBODY_CONCURRENCY, async (id) => {
    const cached = membershipCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      result.set(id, cached);
      return;
    }
    try {
      const data = await withRetry(() => deps.bookingRequest("/client/activeclientmemberships", { token, params: { "request.clientId": id } }));
      const plans = deps.firstListByKey(data, "ClientMemberships").map((item) => String(item?.Name || item?.MembershipName || "").trim()).filter(Boolean);
      const entry = { member: plans.some((name) => !NOT_A_MEMBERSHIP.test(name)), plans, expiresAt: Date.now() + MEMBERSHIP_TTL_MS };
      membershipCache.set(id, entry);
      result.set(id, entry);
    } catch (error) {
      logLeaderboardError(`memberships for client ${id}`, error);
      result.set(id, { member: true, failed: true, plans: ["(lookup failed; using Mindbody Active status)"] });
    }
  });
  return result;
}

function auditReport(events, lateCancels, unscored, progress, ranked, names, memberships = new Map()) {
  const positions = new Map(ranked.map((row) => [row.key, row.position]));
  const scores = new Map(progress.map((row) => [row.id, row]));
  const ids = [...new Set([...events.keys(), ...lateCancels.keys()])];
  const clients = ids.map((id) => {
    const visits = (events.get(id) || []).slice().sort((a, b) => a.classStart.localeCompare(b.classStart));
    const score = scores.get(id) || { points: 0, reformerClasses: 0 };
    const profile = profileCache.get(id);
    return {
      clientId: id,
      name: profile?.fullName || names.get(id) || "",
      member: Boolean(memberships.get(id)?.member),
      mindbodyStatusActive: Boolean(profile?.member),
      memberships: memberships.get(id)?.plans || [],
      boardPosition: positions.get(publicKey(id)) || null,
      points: score.points,
      reformerClasses: score.reformerClasses,
      stretchClasses: visits.filter((visit) => visit.kind === "stretch" && !visit.missed).length,
      noShows: visits.filter((visit) => visit.missed).length,
      lateCancels: (lateCancels.get(id) || []).length,
      visits: [
        ...visits.map((visit) => ({ start: visit.classStart, className: visit.className, kind: visit.kind, outcome: visit.missed ? "no-show" : "completed" })),
        ...(lateCancels.get(id) || []).map((visit) => ({ start: visit.start, className: visit.className, outcome: "late cancel" }))
      ].sort((a, b) => a.start.localeCompare(b.start))
    };
  }).sort((a, b) => b.points - a.points || b.reformerClasses - a.reformerClasses || a.name.localeCompare(b.name));
  const unscoredClasses = [...unscored].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return { clients, unscoredClasses };
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function auditCsv(clients) {
  const header = ["Mindbody ID", "Name", "Member", "Active plans", "Board position", "Points", "Reformer classes", "Stretch classes", "No-shows", "Late cancels", "Visits"];
  const rows = clients.map((row) => [
    row.clientId, row.name, row.member ? "yes" : "no", row.memberships.join("; "), row.boardPosition || "", row.points, row.reformerClasses, row.stretchClasses, row.noShows, row.lateCancels,
    row.visits.map((visit) => `${visit.start.replace("T", " ").slice(0, 16)} ${visit.className} (${visit.outcome})`).join("; ")
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
}
