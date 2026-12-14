import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SCHOOL_SOURCE } from "../src/data/schools-source.ts";
import { HEALTH_STAFF_SOURCE } from "../src/data/health-source.ts";

// Test actual emitted Vercel code with no external network/production identity.
delete process.env["APP_ORIGIN"];
delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
delete process.env["SUPABASE_URL"];
delete process.env["SUPABASE_PUBLISHABLE_KEY"];
const output = resolve(import.meta.dirname, "../.vercel/output");
const nitro = JSON.parse(await readFile(resolve(output, "nitro.json"), "utf8"));
const handler = (await import(pathToFileURL(resolve(output, nitro.serverEntry)).href)).default;
const pending: Promise<unknown>[] = [];
const context = {
  waitUntil(promise: Promise<unknown>) {
    pending.push(promise);
  },
};

for (const [path, expected] of [
  ["/login", 200],
  ["/", 303],
  ["/schools", 404],
  ["/health", 404],
  ["/staff", 404],
  ["/field-app", 404],
  ["/api/auth/session", 503],
  ["/api/auth/logout", 405],
] as const) {
  const response = await handler.fetch(
    new Request(`https://attendance.test${path}`, { headers: { accept: "text/html" } }),
    context,
  );
  assert.equal(response.status, expected, `Unexpected ${path} response; did you build live mode?`);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const body = await response.text();
  if (path === "/login") {
    assert.ok(body.includes("awaiting setup"));
    assert.ok(body.includes("Sign in to my workspace"));
    for (const label of [
      "Deputy Commissioner",
      "Male Office",
      "Female Office",
      "School",
      "Hospital",
    ]) {
      assert.ok(body.includes(label), `Missing account category: ${label}`);
    }
    assert.match(body, /type="password"/);
    assert.match(body, /name="username"/);
    assert.doesNotMatch(body, /name="email"/);
    assert.doesNotMatch(body, /type="radio"|name="demo-role"/);
    assert.doesNotMatch(body, /Choose a view|Sample data|access_token|refresh_token/);
  }
  if (path === "/") assert.equal(response.headers.get("location"), "/login?error=not_configured");
  console.log(`PASS ${path} ${expected}`);
}

const assetDir = resolve(output, "static/assets");
const scripts = (await readdir(assetDir)).filter((name) => name.endsWith(".js"));
assert.ok(scripts.length > 0, "Expected live browser assets");
const sourceMarkers = [
  SCHOOL_SOURCE[0]!.name,
  HEALTH_STAFF_SOURCE.find((row) => row.name.length > 16)!.name,
  "nwdcms-workspace-v4",
];
for (const name of scripts) {
  const script = await readFile(resolve(assetDir, name), "utf8");
  for (const marker of sourceMarkers)
    assert.ok(!script.includes(marker), `${name} contains prototype/source records`);
  assert.doesNotMatch(
    script,
    /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_PUBLISHABLE_KEY|SUPABASE_URL|APP_ORIGIN|sb_secret_/,
  );
}
await Promise.all(pending);
console.log(
  `PASS ${scripts.length} browser assets exclude source records and server configuration`,
);
