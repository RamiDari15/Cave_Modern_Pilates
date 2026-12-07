import { frontDeskStoreConfig } from "./frontDeskStore.mjs";

// Supabase table holding each challenge's locked final standings (see
// supabase/migrations/20261207030000_create_challenge_final_results.sql).
const TABLE = "challenge_final_results";

async function request(config, { method = "GET", query = {}, body, prefer } = {}) {
  const url = new URL(`${config.url}/rest/v1/${TABLE}`);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
  const response = await fetch(url, {
    method,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`Challenge results storage request failed (${response.status}): ${text.slice(0, 200)}`);
    error.status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

// Returns null when Supabase is not configured, so the board still works
// (unlocked) in local development.
export function challengeResultsStore(config = frontDeskStoreConfig()) {
  if (!config) return null;
  return {
    async read(challengeId) {
      const rows = await request(config, { query: { challenge_id: `eq.${challengeId}`, select: "snapshot" } });
      return rows?.[0]?.snapshot || null;
    },
    // First write wins: a later write for the same challenge is ignored.
    async lock(challengeId, snapshot) {
      await request(config, {
        method: "POST",
        body: [{ challenge_id: challengeId, snapshot }],
        prefer: "resolution=ignore-duplicates,return=minimal"
      });
    }
  };
}
