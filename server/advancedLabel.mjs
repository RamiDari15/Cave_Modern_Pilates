// Gives Mindbody's "10+ Classes" client type to clients who reach the class
// minimum. Mindbody's own app only lets that type book Cave Power Hour and
// Cave Intensified. The website's own check (src/advancedClass.js) is separate.
//
// Every Mindbody call is billed, so a nightly run reads only yesterday's
// rosters and the visit history of attendees who might have just reached the
// minimum. Someone missed on a failed night is picked up at their next class.
import { ADVANCED_CLASS_MINIMUM } from "../src/advancedClass.js";
import { addDays, clientVisitSummary, fetchRosters, isCronRequest, mapLimit, studioLocalNow } from "./frontDesk.mjs";
import { frontDeskStoreConfig, readClientRows } from "./frontDeskStore.mjs";

export const ADVANCED_LABEL = Object.freeze({ Id: 100000008, Name: "10+ Classes" });
// Mindbody reports one client type per client, so an update might replace it.
// Nothing requires "Cave All Access" any more; staff-given types are left alone.
const REPLACEABLE_TYPE = "Cave All Access";
// Everyone with the minimum by this moment was labeled by hand in Mindbody.
const LABELED_BY_HAND_AT = Date.parse("2026-12-22T08:00:00Z");
// Only label people whose 10th class is recent, so regulars are never rewritten.
const RECENT_DAYS = 30;
const CONCURRENCY = 4;

// ADVANCED_LABEL_MODE: unset or "off", "test:<client id>" for one client, "on".
export function advancedLabelMode(env = process.env) {
  const value = String(env.ADVANCED_LABEL_MODE || "").trim();
  const test = /^test:\s*(\d+)$/i.exec(value);
  if (test) return { mode: "test", clientId: test[1] };
  return { mode: value.toLowerCase() === "on" ? "on" : "off" };
}

export async function handleAdvancedLabelRequest(request, response, deps) {
  response.setHeader("Cache-Control", "no-store");
  if (!isCronRequest(request)) throw deps.httpError(401, "Not allowed.");

  const { mode, clientId } = advancedLabelMode();
  const result = mode === "off" ? { mode } : mode === "test" ? await labelOne(clientId, deps) : await labelNewlyEligible(deps);
  // Client IDs only: no names or contact details in the logs.
  console.log(`[advanced-label] ${JSON.stringify(result)}`);
  deps.sendJson(response, result.failed?.length ? 502 : 200, result);
  return true;
}

async function labelOne(clientId, deps) {
  const token = await deps.getMindbodyActionToken("Advanced class label test");
  const before = (await clientTypes([clientId], token, deps)).get(clientId);
  if (before === undefined) return { mode: "test", failed: [{ clientId, reason: "Client not found." }] };
  if (isStaffType(before)) return { mode: "test", failed: [{ clientId, reason: `Has the "${before.Name}" type.` }] };

  try {
    await writeLabel(clientId, token, deps);
  } catch (error) {
    return { mode: "test", before, failed: [{ clientId, reason: error.message }] };
  }
  const after = (await clientTypes([clientId], token, deps)).get(clientId) ?? null;
  return { mode: "test", clientId, before, after, confirmed: hasLabel(after) };
}

export async function labelNewlyEligible(deps, now = studioLocalNow()) {
  const token = await deps.getMindbodyActionToken("Advanced class label");
  const today = now.slice(0, 10);
  const yesterday = addDays(today, -1);
  const classes = await fetchRosters(yesterday, yesterday, true, token, deps);
  const attendees = [...new Set(classes.flatMap((item) => item.clientIds))];
  const known = await labeledByHand(attendees);
  const candidates = attendees.filter((id) => !known.has(id));

  const counted = await mapLimit(candidates, CONCURRENCY, async (id) => {
    try {
      return { id, eligible: justReachedMinimum(await clientVisitSummary(id, now, today, true, token, deps), today) };
    } catch (error) {
      return { id, error: error.message };
    }
  });
  const failed = counted.filter((item) => item.error).map((item) => ({ clientId: item.id, reason: item.error }));
  const eligible = counted.filter((item) => item.eligible).map((item) => item.id);
  const types = eligible.length ? await clientTypes(eligible, token, deps) : new Map();
  const labeled = [];

  for (const id of eligible) {
    const type = types.get(id);
    if (hasLabel(type)) continue;
    if (type === undefined || isStaffType(type)) {
      failed.push({ clientId: id, reason: type ? `Has the "${type.Name}" type. Add the label by hand.` : "Client not found." });
      continue;
    }
    try {
      await writeLabel(id, token, deps);
      labeled.push(id);
    } catch (error) {
      failed.push({ clientId: id, reason: error.message });
    }
  }

  // Mindbody can accept an update and ignore a field, so read the result back.
  if (labeled.length) {
    const saved = await clientTypes(labeled, token, deps);
    for (const id of labeled.filter((clientId) => !hasLabel(saved.get(clientId)))) {
      labeled.splice(labeled.indexOf(id), 1);
      failed.push({ clientId: id, reason: "Mindbody did not save the label." });
    }
  }

  return { mode: "on", date: yesterday, classes: classes.length, attendees: attendees.length, checked: candidates.length, labeled, failed };
}

export function justReachedMinimum(summary, today) {
  if (summary.completedCount < ADVANCED_CLASS_MINIMUM) return false;
  const reached = [...summary.byClassId.values()].find((visit) => visit.classNumber === ADVANCED_CLASS_MINIMUM);
  return Boolean(reached) && reached.start.slice(0, 10) >= addDays(today, -RECENT_DAYS);
}

// Saves a visit-history read for regulars. Optional: without it, more is read.
async function labeledByHand(clientIds) {
  const store = frontDeskStoreConfig();
  if (!store || !clientIds.length) return new Set();
  try {
    const rows = await readClientRows(store, clientIds);
    return new Set(rows
      .filter((row) => row.completed_count >= ADVANCED_CLASS_MINIMUM && Date.parse(row.visits_synced_at) < LABELED_BY_HAND_AT)
      .map((row) => String(row.client_id)));
  } catch {
    return new Set();
  }
}

async function clientTypes(clientIds, token, deps) {
  const types = new Map();
  for (let i = 0; i < clientIds.length; i += 50) {
    const data = await deps.bookingRequest("/client/clients", {
      token,
      params: { "request.clientIds": clientIds.slice(i, i + 50), "request.limit": "200" }
    });
    for (const client of deps.firstListByKey(data, "Clients")) types.set(String(client.Id), client.ClientType || null);
  }
  return types;
}

function hasLabel(type) {
  return Number(type?.Id) === ADVANCED_LABEL.Id;
}

function isStaffType(type) {
  return Boolean(type) && !hasLabel(type) && type.Name !== REPLACEABLE_TYPE;
}

function writeLabel(clientId, token, deps) {
  return deps.bookingRequest("/client/updateclient", {
    method: "POST",
    token,
    body: { Client: { Id: clientId, ClientType: { ...ADVANCED_LABEL } }, CrossRegionalUpdate: false }
  });
}
