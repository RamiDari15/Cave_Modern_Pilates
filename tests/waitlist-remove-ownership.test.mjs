import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import test from "node:test";

for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SUPABASE_|VITE_SUPABASE_|SESSION_SECRET$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, { NODE_ENV: "test", SESSION_SECRET: "waitlist-owner-secret", BOOKING_API_KEY: "k", BOOKING_SITE_ID: "s", BOOKING_STAFF_TOKEN: "t" });
const originalExistsSync = fs.existsSync;
fs.existsSync = (path) => [".env", ".env.local"].includes(basename(String(path))) ? false : originalExistsSync(path);
syncBuiltinESMExports();
const { assertOwnWaitlistEntry } = await import("../server/api.mjs");

const roster = (entries) => async (path, options) => {
  assert.equal(path, "/class/waitlistentries");
  assert.deepEqual(options.params["request.clientIds"], ["42"]);
  return { WaitlistEntries: entries };
};

test("the client's own waitlist entry can be removed", async () => {
  await assertOwnWaitlistEntry("42", 900, "t", roster([{ Id: 900, ClientId: "42", ClassId: 1 }]));
});

test("someone else's waitlist entry is refused", async () => {
  await assert.rejects(assertOwnWaitlistEntry("42", 901, "t", roster([{ Id: 900, ClientId: "42" }])), (error) => error.status === 403);
  await assert.rejects(assertOwnWaitlistEntry("42", 900, "t", roster([{ Id: 900, ClientId: "77" }])), (error) => error.status === 403);
});

test("if the check can't run, nothing is removed", async () => {
  await assert.rejects(assertOwnWaitlistEntry("42", 900, "t", async () => { throw new Error("down"); }), (error) => error.status === 503);
});
