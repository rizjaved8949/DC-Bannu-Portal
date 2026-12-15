import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Use HTTPS production configuration while invoking the emitted Vercel handler
// locally. Only Supabase authentication/database calls go over the network.
process.env["APP_ORIGIN"] = "https://nwdconnect.vercel.app";
const root = resolve(import.meta.dirname, "..");
const output = resolve(root, ".vercel/output");
const nitro = JSON.parse(await readFile(resolve(output, "nitro.json"), "utf8"));
const handler = (await import(pathToFileURL(resolve(output, nitro.serverEntry)).href)).default;
const dc = JSON.parse(
  await readFile(resolve(root, "private/credentials/deputy-commissioner.json"), "utf8"),
);
const context = {
  waitUntil(promise: Promise<unknown>) {
    pending.push(promise);
  },
};
const pending: Promise<unknown>[] = [];
const origin = process.env["APP_ORIGIN"];
const response = await handler.fetch(
  new Request(origin + "/api/auth/login", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ username: dc.username, password: dc.password }),
  }),
  context,
);
assert.equal(response.status, 200);
const headers = response.headers.getSetCookie();
assert.ok(headers.every((h: string) => /HttpOnly/i.test(h) && /Secure/i.test(h)));
const cookie = headers.map((header: string) => header.split(";")[0]).join("; ");
const home = await handler.fetch(new Request(origin + "/", { headers: { cookie } }), context);
assert.equal(home.status, 200);
const html = await home.text();
assert.ok(html.includes("District dashboard"));
assert.ok(html.includes("Attendance dashboard"));
assert.ok(html.includes("District management system"));
assert.ok(!html.includes("District attendance management"));
for (const label of [
  "Facilities &amp; map",
  "Reports inbox",
  "Review queue",
  "Complaints",
  "Field app",
  "Staff",
  "Mark attendance",
  "Names for attendance",
  "Change requests",
])
  assert.ok(html.includes(label), `Missing live navigation: ${label}`);
assert.ok(html.includes("Daily records"));
assert.ok(!html.includes('type="file"'));
assert.ok(!html.includes(dc.password));
const metaResponse = await handler.fetch(
  new Request(origin + "/api/attendance/meta", { headers: { cookie } }),
  context,
);
assert.equal(metaResponse.status, 200);
const meta = await metaResponse.json();
const summaryResponse = await handler.fetch(
  new Request(origin + "/api/attendance/summary?date=" + meta.today, { headers: { cookie } }),
  context,
);
assert.equal(summaryResponse.status, 200);
assert.equal((await summaryResponse.json()).institutions, 1280);
for (const path of [
  "/api/workspace/complaints",
  `/api/attendance/days?from=${meta.today}&to=${meta.today}&review=true`,
]) {
  const result = await handler.fetch(new Request(origin + path, { headers: { cookie } }), context);
  assert.equal(result.status, 200);
  const page = await result.json();
  assert.ok(Array.isArray(page.rows));
  assert.equal(page.page_size, 20);
}
for (const [path, total] of [
  ["/api/workspace/register?kind=school&size=10", 950],
  ["/api/workspace/register?kind=hospital&size=10", 330],
  ["/api/workspace/staff-register?size=10", 1870],
] as const) {
  const result = await handler.fetch(new Request(origin + path, { headers: { cookie } }), context);
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.total, total);
  assert.equal(data.page_size, 10);
  assert.equal(data.rows.length, 10);
  if (path.includes("staff-register")) {
    assert.equal(data.source_total, 1871);
    assert.equal(data.repeated_rows, 1);
  }
}
const out = await handler.fetch(
  new Request(origin + "/api/auth/logout", { method: "POST", headers: { origin, cookie } }),
  context,
);
assert.equal(out.status, 200);
await Promise.all(pending);
console.log(
  "PASS emitted Vercel handler: real DC password login, Secure HttpOnly cookies, authenticated SSR workspace and logout. No deployment performed.",
);
