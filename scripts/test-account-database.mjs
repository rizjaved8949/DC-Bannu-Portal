import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}',updated_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
grant usage on schema auth to authenticated,service_role; grant execute on all functions in schema auth to authenticated,service_role;`);
const sql = await readFile(
  new URL("../supabase/migrations/202612140001_username_accounts.sql", import.meta.url),
  "utf8",
);
await db.exec(sql);
await db.exec(
  await readFile(
    new URL("../supabase/migrations/202612140002_scope_constraints.sql", import.meta.url),
    "utf8",
  ),
);
console.log("PASS additive migration executes on PostgreSQL");
await db.exec(
  await readFile(
    new URL("../supabase/migrations/202612140003_dashboard_reports.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  await readFile(
    new URL("../supabase/migrations/202612140004_staff_details.sql", import.meta.url),
    "utf8",
  ),
);

const scalar = async (query, params = []) =>
  Object.values((await db.query(query, params)).rows[0])[0];
async function as(role, user, work) {
  await db.exec(`set role ${role}`);
  await db.query(
    "select set_config('request.jwt.claim.role',$1,false),set_config('request.jwt.claim.sub',$2,false)",
    [role, user ?? ""],
  );
  try {
    return await work();
  } finally {
    await db.exec("reset role");
  }
}
const rpc = (name, args = []) =>
  scalar(`select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")})`, args);
const uid = "40000000-0000-4000-8000-000000000001";
const other = "40000000-0000-4000-8000-000000000002";
const schoolUser = "40000000-0000-4000-8000-000000000003";
const req = (suffix) => `60000000-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
const denied = async (work) => {
  await assert.rejects(work, (e) => e.code === "42501");
};
await denied(() => as("anon", null, () => rpc("nwdcms_access_context")));
await denied(() =>
  as("authenticated", other, () =>
    rpc("nwdcms_prepare_dc_bootstrap", ["nwd-dc", "North Waziristan"]),
  ),
);
const boot = await as("service_role", null, () =>
  rpc("nwdcms_prepare_dc_bootstrap", ["nwd-dc", "North Waziristan"]),
);
await db.query(
  "insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,'nwd-dc@accounts.nwdconnect.invalid',now(),$2)",
  [uid, { nwdcms_bootstrap: boot.reservation_id }],
);
const dc = await as("service_role", null, () =>
  rpc("nwdcms_complete_dc_bootstrap", [boot.reservation_id, uid]),
);
assert.equal(dc.username, "nwd-dc");
assert.equal(dc.tenant_id, boot.district_id);
const context = await as("authenticated", uid, () => rpc("nwdcms_access_context"));
assert.equal(context.memberships[0].role_code, "dc");
console.log("PASS restricted bootstrap and authenticated database context");
const input = {
  district_id: boot.district_id,
  name: "Female education office",
  section: "Female",
  sub_division: null,
  management: "manage",
  reason: "Create the source district office",
  request_id: req(1),
};
const office = await as("authenticated", uid, () => rpc("nwdcms_create_office", [input]));
assert.deepEqual(
  await as("authenticated", uid, () => rpc("nwdcms_create_office", [input])),
  office,
);
await assert.rejects(
  () =>
    as("authenticated", uid, () =>
      rpc("nwdcms_create_office", [{ ...input, name: "Changed office" }]),
    ),
  (e) => e.code === "23505",
);
const source = {
  source_key: "school:female:1",
  external_id: "SCH-12345",
  kind: "school",
  name: "Source school",
  code: "12345",
  username: "sch-12345",
  section: "Female",
  sub_division: null,
  tehsil: null,
  location: null,
  operational: true,
  source_file: "Verified.xlsx",
  source_serial: 1,
  source_record: { emis: "12345" },
};
const batch = { district_id: boot.district_id, import_id: "a".repeat(64), records: [source] };
assert.deepEqual(await as("authenticated", uid, () => rpc("nwdcms_import_institutions", [batch])), {
  inserted: 1,
  unchanged: 0,
});
assert.deepEqual(await as("authenticated", uid, () => rpc("nwdcms_import_institutions", [batch])), {
  inserted: 0,
  unchanged: 1,
});
await assert.rejects(
  () =>
    as("authenticated", uid, () =>
      rpc("nwdcms_import_institutions", [
        { ...batch, records: [{ ...source, name: "Overwrite" }] },
      ]),
    ),
  (e) => e.code === "23505",
);
const directory = await as("authenticated", uid, () =>
  rpc("nwdcms_list_managed_tenants", ["school", "", 1, 20]),
);
assert.equal(directory.total, 1);
const school = directory.rows[0];
console.log("PASS office idempotency, import preservation and paginated directory");
async function createAccount(tenant, user, request, username) {
  const reservation = await as("authenticated", uid, () =>
    rpc("nwdcms_prepare_account_creation", [
      {
        tenant_id: tenant.id,
        username,
        display_name: tenant.name,
        reason: "Create the assigned institution account",
        request_id: req(request),
      },
    ]),
  );
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)",
    [
      user,
      username + "@accounts.nwdconnect.invalid",
      { nwdcms_reservation: reservation.reservation_id },
    ],
  );
  return as("authenticated", uid, () =>
    rpc("nwdcms_complete_account_creation", [reservation.reservation_id, user]),
  );
}
await createAccount(office, other, 2, "office-female");
await createAccount(school, schoolUser, 3, source.username);
await denied(() => as("authenticated", other, () => rpc("nwdcms_managed_tenant", [school.id])));
const assign = {
  institution_id: school.id,
  office_id: office.id,
  management: "view",
  reason: "Explicit view assignment for review",
  request_id: req(4),
};
await as("authenticated", uid, () => rpc("nwdcms_assign_institution", [assign]));
await denied(() => as("authenticated", other, () => rpc("nwdcms_managed_tenant", [school.id])));
await as("authenticated", uid, () =>
  rpc("nwdcms_assign_institution", [{ ...assign, management: "manage", request_id: req(5) }]),
);
assert.equal(
  (await as("authenticated", other, () => rpc("nwdcms_managed_tenant", [school.id]))).id,
  school.id,
);
await denied(() => as("authenticated", other, () => rpc("nwdcms_managed_tenant", [office.id])));
await denied(() =>
  as("authenticated", schoolUser, () => rpc("nwdcms_managed_tenant", [school.id])),
);
await denied(() => as("authenticated", other, () => rpc("nwdcms_import_institutions", [batch])));
console.log("PASS explicit assignments, view-only denial and institutional provisioning denial");
const status = {
  tenant_id: school.id,
  active: false,
  reason: "Disable institutional access for review",
  request_id: req(6),
};
await as("authenticated", other, () => rpc("nwdcms_set_account_active", [status]));
assert.equal(await as("authenticated", schoolUser, () => rpc("nwdcms_access_context")), null);
await as("authenticated", other, () =>
  rpc("nwdcms_set_account_active", [{ ...status, active: true, request_id: req(7) }]),
);
assert.equal(
  (await as("authenticated", schoolUser, () => rpc("nwdcms_access_context"))).user_id,
  schoolUser,
);
const reset = await as("authenticated", other, () =>
  rpc("nwdcms_prepare_password_reset", [
    { tenant_id: school.id, reason: "Verified institutional password reset", request_id: req(8) },
  ]),
);
await denied(() =>
  as("authenticated", other, () => rpc("nwdcms_complete_password_reset", [reset.reservation_id])),
);
await db.query(
  "update auth.users set raw_app_meta_data=raw_app_meta_data||$1::jsonb,updated_at=now() where id=$2",
  [{ nwdcms_password_reset: reset.reservation_id }, schoolUser],
);
assert.equal(
  (
    await as("authenticated", other, () =>
      rpc("nwdcms_complete_password_reset", [reset.reservation_id]),
    )
  ).username,
  source.username,
);
console.log("PASS immediate account revocation, restoration and confirmed reset audit");
await denied(() =>
  as("authenticated", other, () => db.exec("update nwdcms_private.tenants set name='Injected'")),
);
await denied(() =>
  as("authenticated", other, () => db.exec("select * from nwdcms_private.accounts")),
);
await denied(() => db.exec("update nwdcms_private.audit set reason='Tampered'"));
const schoolRows = await as("authenticated", schoolUser, () =>
  db.query("select id from nwdcms_private.tenants"),
);
assert.deepEqual(
  schoolRows.rows.map((r) => r.id),
  [school.id],
);
console.log("PASS direct table RLS, revoked writes and immutable audit");
const maleOffice = await as("authenticated", uid, () =>
  rpc("nwdcms_create_office", [
    { ...input, name: "Male education office", section: "Male", request_id: req(9) },
  ]),
);
await denied(() =>
  as("authenticated", uid, () =>
    rpc("nwdcms_assign_institution", [
      { ...assign, office_id: maleOffice.id, management: "manage", request_id: req(10) },
    ]),
  ),
);
await denied(() =>
  db.query(
    "update nwdcms_private.memberships set permissions=array['accounts.manage'] where user_id=$1",
    [schoolUser],
  ),
);
const foreignDistrict = "10000000-0000-4000-8000-000000000099";
const foreignInstitution = "30000000-0000-4000-8000-000000000099";
await db.query(
  "insert into nwdcms_private.tenants(id,district_id,kind,name,login_name) values($1,$1,'district','Other district','other-district')",
  [foreignDistrict],
);
await db.query(
  "insert into nwdcms_private.tenants(id,district_id,kind,name,login_name,source_key,external_id,source_payload,operational) values($1,$2,'school','Other school','other-school','other:1','OTHER-1','{}',true)",
  [foreignInstitution, foreignDistrict],
);
await denied(() =>
  as("authenticated", uid, () => rpc("nwdcms_managed_tenant", [foreignInstitution])),
);
await denied(() =>
  as("authenticated", uid, () =>
    rpc("nwdcms_create_office", [{ ...input, district_id: foreignDistrict, request_id: req(11) }]),
  ),
);
console.log("PASS gender-scoped assignment checks, capability ceilings and cross-district denial");
const initialSummary = await as("authenticated", uid, () => rpc("nwdcms_workspace_summary"));
assert.equal(initialSummary.schools, 1);
assert.equal(initialSummary.reports_today, 0);
await assert.rejects(
  () =>
    as("authenticated", uid, () =>
      rpc("nwdcms_create_office", [
        { ...input, name: "Mixed office", section: "Mixed", request_id: req(12) },
      ]),
    ),
  (e) => e.code === "23514",
);

assert.equal(
  (await as("authenticated", other, () => rpc("nwdcms_read_institutions", ["school", "", 1, null])))
    .total,
  1,
);
await denied(() =>
  as("authenticated", other, () => rpc("nwdcms_read_institution", [foreignInstitution])),
);
const daily = {
  institution_id: school.id,
  request_id: req(13),
  staff_present: 4,
  staff_total: 5,
  students_present: 80,
  students_total: 100,
  patients_seen: null,
  notes: "Daily source-free test submission",
};
const received = await as("authenticated", schoolUser, () => rpc("nwdcms_submit_report", [daily]));
assert.equal(received.status, "received");
assert.deepEqual(
  await as("authenticated", schoolUser, () => rpc("nwdcms_submit_report", [daily])),
  received,
);
assert.equal(
  (await as("authenticated", uid, () => rpc("nwdcms_read_reports", [1, "", null]))).total,
  1,
);
assert.equal(
  (await as("authenticated", other, () => rpc("nwdcms_read_reports", [1, "", null]))).total,
  1,
);
await denied(() =>
  as("authenticated", schoolUser, () =>
    rpc("nwdcms_review_report", [
      {
        report_id: received.id,
        request_id: req(14),
        status: "verified",
        reason: "Unauthorized school review attempt",
      },
    ]),
  ),
);
const reviewed = await as("authenticated", other, () =>
  rpc("nwdcms_review_report", [
    {
      report_id: received.id,
      request_id: req(14),
      status: "verified",
      reason: "Office checked the submitted totals",
    },
  ]),
);
assert.equal(reviewed.status, "verified");
await as("authenticated", schoolUser, () =>
  rpc("nwdcms_submit_report", [{ ...daily, request_id: req(15), staff_present: 3 }]),
);
const afterSummary = await as("authenticated", uid, () => rpc("nwdcms_workspace_summary"));
assert.equal(afterSummary.reports_today, 1);
assert.equal(afterSummary.staff_present, 3);
assert.equal(afterSummary.pending_review, 1);
const sourceStaff = {
  serial: 1,
  name: "Source HR staff",
  facilitySerial: null,
  facilityName: "Unmatched source facility",
  designation: null,
  contact: null,
  subDivision: "Mirali",
  tehsil: null,
};
await as("authenticated", uid, () => rpc("nwdcms_import_staff", [boot.district_id, [sourceStaff]]));
assert.equal((await as("authenticated", uid, () => rpc("nwdcms_read_staff", ["", 1]))).total, 1);
assert.equal((await as("authenticated", other, () => rpc("nwdcms_read_staff", ["", 1]))).total, 0);
assert.equal(
  (await as("authenticated", other, () => db.query("select * from nwdcms_private.staff_register")))
    .rows.length,
  0,
);
console.log(
  "PASS scoped dashboards, real report ingestion/review, latest daily coverage and unmatched staff isolation",
);
const maleUser = "40000000-0000-4000-8000-000000000004";
await createAccount(maleOffice, maleUser, 16, "office-male");
assert.equal(
  (await as("authenticated", maleUser, () => rpc("nwdcms_read_reports", [1, "", null]))).total,
  0,
);
assert.equal(
  (
    await as("authenticated", maleUser, () =>
      db.query("select * from nwdcms_private.daily_reports"),
    )
  ).rows.length,
  0,
);
assert.equal(
  (await as("authenticated", maleUser, () => rpc("nwdcms_workspace_summary"))).schools,
  0,
);
await denied(() =>
  as("authenticated", maleUser, () => rpc("nwdcms_read_institution", [school.id])),
);
await assert.rejects(
  () =>
    as("authenticated", schoolUser, () =>
      rpc("nwdcms_submit_report", [
        {
          ...daily,
          request_id: req(17),
          students_present: null,
          students_total: null,
          patients_seen: 10,
        },
      ]),
    ),
  (e) => e.code === "22023",
);
console.log(
  "PASS cross-office incoming report denial and institution-specific submission validation",
);
const { testAttendance } = await import("./test-attendance-database.mjs");
await testAttendance({
  db,
  as,
  rpc,
  scalar,
  denied,
  req,
  uid,
  other,
  schoolUser,
  maleUser,
  school,
  boot,
});
const { testDistrictOperations } = await import("./test-district-operations.mjs");
await testDistrictOperations({
  db,
  as,
  rpc,
  scalar,
  denied,
  req,
  uid,
  other,
  schoolUser,
  maleUser,
  school,
});
const { testReferenceRegisters } = await import("./test-reference-registers.mjs");
await testReferenceRegisters({ db, as, rpc, denied, uid, other, maleUser, schoolUser, school });
const { testRegisterAccuracy } = await import("./test-register-accuracy.mjs");
await testRegisterAccuracy({ db, as, rpc, denied, uid, other, maleUser, school });
await db.close();
