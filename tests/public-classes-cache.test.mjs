import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import test from "node:test";

// Synthetic credentials and mocked Mindbody only.
for (const key of Object.keys(process.env)) {
  if (/^(BOOKING_|MINDBODY_|SUPABASE_|VITE_SUPABASE_|SESSION_SECRET$)/.test(key)) delete process.env[key];
}
Object.assign(process.env, { NODE_ENV: "test", SESSION_SECRET: "public-classes-secret", BOOKING_API_KEY: "k", BOOKING_SITE_ID: "s", BOOKING_STAFF_TOKEN: "t" });
const isEnvFile = (path) => [".env", ".env.local"].includes(basename(String(path)));
const originalExistsSync = fs.existsSync;
fs.existsSync = (path) => isEnvFile(path) ? false : originalExistsSync(path);
syncBuiltinESMExports();

const { default: handler } = await import("../server/vercel-handler.mjs");
const { PUBLIC_CLASSES_CACHE_CONTROL } = await import("../server/api.mjs");

const upstream = [];
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(9, 0, 0, 0); return d.toISOString().slice(0, 19); };
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  upstream.push(url.pathname);
  const classes = [1, 45].map((offset, index) => ({ Id: 100 + index, StartDateTime: day(offset), EndDateTime: day(offset), ClassDescription: { Name: "Cave Reformer" }, MaxCapacity: 10, TotalBooked: 3, IsCanceled: false }));
  return new Response(JSON.stringify({ Classes: classes, PaginationResponse: { TotalResults: classes.length } }), { status: 200 });
};

function call(path, headers = {}) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, headers: {}, headersSent: false, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, end(body) { resolve({ status: this.statusCode, headers: this.headers, body: JSON.parse(body) }); } };
    handler({ method: "GET", url: path, headers: { "user-agent": "Mozilla/5.0", host: "localhost", ...headers } }, res);
  });
}

test("public class list is CDN-cacheable and never reads a session", async () => {
  const result = await call("/api/mindbody/classes?scope=public", { cookie: "cave_session=anything" });
  assert.equal(result.status, 200);
  assert.equal(result.headers["cache-control"], PUBLIC_CLASSES_CACHE_CONTROL);
  assert.ok(result.body.data.classes.length >= 1);
  assert.ok(upstream.every((path) => path.endsWith("/class/classes")), upstream.join(","));
});

test("the personal class list stays private", async () => {
  const result = await call("/api/mindbody/classes");
  assert.equal(result.status, 200);
  assert.match(String(result.headers["cache-control"]), /no-store/);
});

test("the schedule reads two date ranges and reuses them", async () => {
  const { __liveClassesTest } = await import("../server/api.mjs");
  __liveClassesTest.invalidateLiveClasses();
  upstream.length = 0;
  await Promise.all([call("/api/mindbody/classes?scope=public"), call("/api/mindbody/classes?scope=public")]);
  assert.equal(upstream.filter((p) => p.endsWith("/class/classes")).length, 2, "near + far, shared by both requests");
  upstream.length = 0;
  const again = await call("/api/mindbody/classes?scope=public");
  assert.equal(upstream.length, 0);
  // Each mocked range returns the same two classes; they are merged by id.
  assert.equal(again.body.data.classes.length, new Set(again.body.data.classes.map((c) => c.id)).size);
});
