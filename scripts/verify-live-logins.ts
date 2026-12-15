import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { districtApi } from "./admin-api.ts";

const root = resolve(import.meta.dirname, "..");
const dc = JSON.parse(
  await readFile(resolve(root, "private/credentials/deputy-commissioner.json"), "utf8"),
);
const offices = JSON.parse(
  await readFile(resolve(root, "private/credentials/offices.json"), "utf8"),
);
const manifest = JSON.parse(
  await readFile(resolve(root, "private/onboarding/institutions.json"), "utf8"),
);
// CSV is emitted with RFC4180 double-quoted fields by our provisioning command.
const csv = (await readFile(resolve(root, "private/credentials/institution-logins.csv"), "utf8"))
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) =>
    [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map((match) => match[1]!.replaceAll('""', '"')),
  );
assert.equal(csv.length, 1280);
const credentials = new Map(csv.map((row) => [row[2], { username: row[2], password: row[3] }]));
const district = await districtApi();
const directory = async (kind: string, username: string) => {
  const data = (await district.api(
    `/api/admin/tenants?${new URLSearchParams({ kind, search: username })}`,
  )) as { rows: { id: string; username: string }[] };
  const record = data.rows.find((r) => r.username === username);
  assert.ok(record);
  return record;
};
const samples = [];
for (const kind of ["school", "hospital"])
  for (const section of ["Male", "Female"]) {
    const row = manifest.rows.find(
      (r: { kind: string; section: string }) => r.kind === kind && r.section === section,
    );
    assert.ok(row);
    samples.push({
      ...credentials.get(row.username),
      kind,
      section,
      tenant: (await directory(kind, row.username)).id,
    });
  }
const unspecified = manifest.rows.find(
  (r: { kind: string; section: string }) => r.kind === "hospital" && r.section === "Unspecified",
);
samples.push({
  ...credentials.get(unspecified.username),
  kind: "hospital",
  section: "Unspecified",
  tenant: (await directory("hospital", unspecified.username)).id,
});
await district.close();
const origin = new URL(process.env["APP_ORIGIN"]!).origin;
async function session(username: string, password: string) {
  const cookies = new Map<string, string>();
  async function call(path: string, body?: unknown) {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      redirect: "manual",
      headers: {
        origin,
        cookie: [...cookies].map(([k, v]) => k + "=" + v).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const h of response.headers.getSetCookie()) {
      const pair = h.split(";")[0]!;
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }
  assert.equal(
    (await call("/api/auth/login", { username, password })).status,
    200,
    "Real password login must succeed",
  );
  const response = await call("/api/auth/session");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const { principal } = await response.json();
  return { call, principal };
}
const results: string[] = [];
for (const sample of [
  { ...dc, kind: "district", section: "Mixed", tenant: dc.district_id },
  ...["Male", "Female"].map((section) => ({
    ...offices[section],
    kind: "office",
    section,
    tenant: offices[section].id,
  })),
  ...samples,
]) {
  const { call, principal } = await session(sample.username, sample.password);
  assert.equal(principal.memberships.length, 1);
  assert.equal(principal.memberships[0].tenant_id, sample.tenant);
  assert.equal(principal.memberships[0].tenant_kind, sample.kind);
  if (sample.kind === "district") {
    const data = await (await call("/api/admin/tenants?kind=school")).json();
    assert.equal(data.total, 950);
  } else if (sample.kind === "office") {
    for (const kind of ["school", "hospital"]) {
      const response = await call("/api/admin/tenants?kind=" + kind);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(
        data.total,
        kind === "school"
          ? sample.section === "Male"
            ? 472
            : 478
          : sample.section === "Male"
            ? 245
            : 82,
      );
      assert.ok(data.rows.every((r: { section: string }) => r.section === sample.section));
    }
    const foreign = samples.find((s) => s.kind === "school" && s.section !== sample.section)!;
    const rejected = await call("/api/admin/accounts", {
      tenant_id: foreign.tenant,
      username: "verification-rejected",
      display_name: "Existing institution",
      reason: "Read-only security verification of an existing out-of-scope account",
      request_id: randomUUID(),
    });
    assert.equal(rejected.status, 403);
  } else {
    assert.equal((await call("/api/admin/tenants?kind=school")).status, 403);
    assert.equal(principal.assignments.length, 0);
  }
  const summaryResponse = await call("/api/workspace/summary");
  assert.equal(summaryResponse.status, 200);
  const summary = await summaryResponse.json();
  const expectedSchools =
    sample.kind === "district"
      ? 950
      : sample.kind === "office"
        ? sample.section === "Male"
          ? 472
          : 478
        : sample.kind === "school"
          ? 1
          : 0;
  const expectedHealth =
    sample.kind === "district"
      ? 330
      : sample.kind === "office"
        ? sample.section === "Male"
          ? 245
          : 82
        : sample.kind === "hospital"
          ? 1
          : 0;
  assert.equal(summary.schools, expectedSchools);
  assert.equal(summary.hospitals, expectedHealth);
  if (sample.kind === "district") assert.equal(summary.named_staff, 1871);
  const registerResponse = await call("/api/workspace/register?size=10");
  assert.equal(registerResponse.status, 200);
  const register = await registerResponse.json();
  assert.equal(register.total, expectedSchools + expectedHealth);
  assert.equal(register.snapshot.schools, expectedSchools);
  assert.equal(register.snapshot.hospitals, expectedHealth);
  assert.equal(register.page_size, 10);
  if (sample.kind === "office")
    assert.ok(register.rows.every((r: { section: string }) => r.section === sample.section));
  if (sample.kind === "school" || sample.kind === "hospital")
    assert.ok(register.rows.every((r: { id: string }) => r.id === sample.tenant));
  const staffRegisterResponse = await call("/api/workspace/staff-register?match=unmatched&size=10");
  assert.equal(staffRegisterResponse.status, 200);
  assert.equal((await staffRegisterResponse.json()).total, sample.kind === "district" ? 236 : 0);
  for (const kind of ["school", "hospital"]) {
    const response = await call("/api/workspace/institutions?kind=" + kind);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.total, kind === "school" ? expectedSchools : expectedHealth);
    if (sample.kind === "office")
      assert.ok(data.rows.every((r: { section: string }) => r.section === sample.section));
    if (sample.kind !== "district" && sample.kind !== "office")
      assert.ok(data.rows.every((r: { id: string }) => r.id === sample.tenant));
  }
  if (sample.kind === "office") {
    const foreign = samples.find((s) => s.kind === "school" && s.section !== sample.section)!;
    assert.equal((await call("/api/workspace/institution?id=" + foreign.tenant)).status, 403);
  }
  const reports = await call("/api/workspace/reports");
  assert.equal(reports.status, 200);
  const metaResponse = await call("/api/attendance/meta");
  assert.equal(metaResponse.status, 200);
  const meta = await metaResponse.json();
  const attendanceResponse = await call("/api/attendance/summary?date=" + meta.today);
  assert.equal(attendanceResponse.status, 200);
  const attendance = await attendanceResponse.json();
  assert.equal(attendance.institutions, expectedSchools + expectedHealth);
  if (sample.kind === "district") assert.ok(attendance.staff >= 1635);
  if (sample.kind === "school" || sample.kind === "hospital") {
    const ownRoster = await call(
      `/api/attendance/roster?institution=${sample.tenant}&date=${meta.today}`,
    );
    assert.equal(ownRoster.status, 200);
    const roster = await ownRoster.json();
    assert.equal(roster.institution_id, sample.tenant);
    assert.ok(
      roster.rows.every((r: { institution_id: string }) => r.institution_id === sample.tenant),
    );
    assert.equal(roster.can_manage_names, true);
  }
  if (sample.kind === "office" || sample.kind === "school" || sample.kind === "hospital") {
    const foreign = samples.find(
      (s) =>
        s.kind === "school" &&
        s.tenant !== sample.tenant &&
        (sample.kind !== "office" || s.section !== sample.section),
    )!;
    assert.equal(
      (await call(`/api/attendance/roster?institution=${foreign.tenant}&date=${meta.today}`))
        .status,
      403,
    );
  }
  assert.equal((await call("/api/workspace/submit", {})).status, 410);
  await call("/api/auth/logout", {});
  assert.equal((await call("/api/auth/session")).status, 401);
  const label = `${sample.kind}/${sample.section}`;
  results.push(label);
  console.log(`PASS real login, scope and sign-out: ${label}`);
}
await writeFile(
  resolve(root, "private/onboarding/login-verification.json"),
  JSON.stringify({ verified: true, roles: results }, null, 2) + "\n",
  { mode: 0o600 },
);
