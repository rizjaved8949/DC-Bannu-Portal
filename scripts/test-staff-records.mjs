// Staff service records (schema version 12) on a real PostgreSQL engine.
// Applies every migration in order, seeds one district, office, hospital and school,
// then checks who may record staff, which designations they may use and which
// service details a save requires.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}',updated_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
grant usage on schema auth to authenticated,service_role; grant execute on all functions in schema auth to authenticated,service_role;`);
const dir = new URL("../supabase/migrations/", import.meta.url);
for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
  await db.exec(await readFile(new URL(file, dir), "utf8"));
console.log("PASS all migrations, including version 12, execute in order");

const scalar = async (query, params = []) =>
  Object.values((await db.query(query, params)).rows[0])[0];
async function as(user, work) {
  await db.exec("set role authenticated");
  await db.query(
    "select set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.sub',$1,false)",
    [user],
  );
  try {
    return await work();
  } finally {
    await db.exec("reset role");
  }
}
const rpc = (user, name, args = []) =>
  as(user, () =>
    scalar(`select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")})`, args),
  );
const rejects = (work, code) => assert.rejects(work, (e) => e.code === code);
let counter = 0;
const id = (prefix) => `${prefix}0000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

const district = id("1");
const office = id("2");
const hospital = id("3");
const school = id("4");
const users = { dc: id("5"), office: id("5"), hospital: id("5"), school: id("5") };
await db.query(
  `insert into nwdcms_private.tenants(id,district_id,kind,name,login_name) values($1,$1,'district','North Waziristan','nwd-dc')`,
  [district],
);
await db.query(
  `insert into nwdcms_private.tenants(id,district_id,kind,name,section,login_name) values($1,$2,'office','Male office','Male','male-office')`,
  [office, district],
);
for (const [tenant, kind, login] of [
  [hospital, "hospital", "hf-806058"],
  [school, "school", "sch-64025"],
]) {
  await db.query(
    `insert into nwdcms_private.tenants(id,district_id,kind,name,section,sub_division,tehsil,login_name,source_key,external_id,source_payload,operational)
     values($1,$2,$3,$4,'Male','Miranshah','Miranshah',$5,$5,$5,'{}',true)`,
    [tenant, district, kind, kind === "hospital" ? "BHU Test" : "GHS Test", login],
  );
  await db.query("select nwdcms_private.seed_designations($1)", [tenant]);
}
const roles = [
  [users.dc, district, "dc", "nwd-dc"],
  [users.office, office, "office_manage", "male-office"],
  [users.hospital, hospital, "institution_manage", "hf-806058"],
  [users.school, school, "institution_manage", "sch-64025"],
];
for (const [user, tenant, role, username] of roles) {
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())", [
    user,
    `${username}@accounts.nwdconnect.invalid`,
  ]);
  await db.query(
    "insert into nwdcms_private.profiles(user_id,display_name,enabled) values($1,$2,true)",
    [user, username],
  );
  await db.query(
    "insert into nwdcms_private.accounts(tenant_id,user_id,username) values($1,$2,$3)",
    [tenant, user, username],
  );
  await db.query(
    "insert into nwdcms_private.memberships(user_id,tenant_id,district_id,role_code,permissions) values($1,$2,$3,$4,nwdcms_private.capabilities($4))",
    [user, tenant, district, role],
  );
}
await db.query(
  "insert into nwdcms_private.assignments(office_id,institution_id,district_id,permissions) values($1,$2,$3,nwdcms_private.capabilities('office_manage'))",
  [office, hospital, district],
);

const config = await rpc(users.hospital, "nwdcms_org_configuration", [hospital]);
assert.equal(config.can_manage, false, "an institution never manages its own designations");
const designation = (name) => config.designations.find((d) => d.name === name).id;
const request = () => crypto.randomUUID();

// The hospital cannot add a designation; its office can.
await rejects(
  () =>
    rpc(users.hospital, "nwdcms_org_configure", [
      {
        institution_id: hospital,
        action: "designation.add",
        category_id: config.categories[0].id,
        name: "Self-made role",
        reason: "Trying to add a designation",
        request_id: request(),
      },
    ]),
  "42501",
);
const doctors = config.categories.find((c) => c.name === "Doctors");
const added = await rpc(users.office, "nwdcms_org_configure", [
  {
    institution_id: hospital,
    action: "designation.add",
    category_id: doctors.id,
    name: "Women Medical Officer",
    reason: "Adding a designation the facility needs",
    request_id: request(),
  },
]);
assert.ok(added.designations.some((d) => d.name === "Women Medical Officer"));
console.log("PASS only the office adds designations; the hospital cannot");

const base = {
  institution_id: hospital,
  person_id: null,
  expected_version: 0,
  name: "Dr Ayesha Khan",
  father_name: "Gul Khan",
  cnic: "11101-2345678-1",
  b_form: null,
  dob: "1988-04-12",
  gender: "Female",
  address: "House 4, Main Bazaar, Miranshah",
  district: "North Waziristan",
  tehsil: "Miranshah",
  designation_id: designation("Medical Officer"),
  mobile: "0300-1234567",
  additional_contact: null,
  employment_type: "Regular",
  bps: 17,
  personnel_number: "hf-17-0042",
  appointment_date: "2014-03-01",
  posting_date: "2021-07-15",
  qualification: "MBBS",
  specialization: "General medicine",
  council: "PMDC",
  council_number: "12345-P",
  council_valid_until: "2027-12-31",
  duty_shift: "Morning",
  reason: "Registering an employee with complete information",
};
const save = (user, input) =>
  rpc(user, "nwdcms_employee_save", [{ ...input, request_id: request() }]);

// A doctor needs a PMDC registration, a pay scale when regular, and dates in order.
for (const [change, why] of [
  [{ council: null, council_number: null }, "a doctor without PMDC registration"],
  [{ council: "PNMC" }, "a doctor registered with the nursing council"],
  [{ bps: null }, "a regular post without a pay scale"],
  [{ duty_shift: null }, "a hospital employee without a duty shift"],
  [{ posting_date: "2010-01-01" }, "a posting before the first appointment"],
  [{ appointment_date: "2000-01-01" }, "an appointment before the age of 15"],
  [{ appointment_date: "2999-01-01", posting_date: "2999-01-02" }, "a future appointment"],
  [{ qualification: "" }, "no qualification"],
  [{ employment_type: "Permanent" }, "an unknown employment type"],
  [{ designation_id: crypto.randomUUID() }, "a designation outside the allowed list"],
]) {
  await rejects(() => save(users.hospital, { ...base, ...change }), "22023").catch((e) => {
    throw new Error(`Expected rejection for ${why}: ${e.message}`);
  });
}
console.log("PASS service details are required and checked for clinical staff");

await rejects(() => save(users.office, base), "42501");
await rejects(() => save(users.dc, base), "42501");
await rejects(() => save(users.school, base), "42501");
console.log("PASS only the hospital itself records its own staff");

const saved = await save(users.hospital, base);
assert.equal(saved.complete, true);
assert.equal(saved.service_complete, true);
assert.equal(saved.personnel_number, "HF-17-0042");
assert.equal(saved.attendance_category, "doctor");
assert.equal(saved.version, 1);

// Editing needs the current version; a stale edit is refused.
const edited = await save(users.hospital, {
  ...base,
  person_id: saved.id,
  expected_version: 1,
  duty_shift: "Night",
  reason: "Updating employee information",
});
assert.equal(edited.duty_shift, "Night");
assert.equal(edited.version, 2);
await rejects(
  () => save(users.hospital, { ...base, person_id: saved.id, expected_version: 1 }),
  "P1003",
);
console.log("PASS a hospital registers and edits an employee, with stale edits refused");

// A nurse needs PNMC; a driver needs no council and no pay scale on daily wages.
const nurse = await save(users.hospital, {
  ...base,
  name: "Nasreen Bibi",
  cnic: "11101-2345678-2",
  designation_id: designation("Nurse"),
  personnel_number: null,
  bps: 16,
  qualification: "Diploma in General Nursing",
  specialization: null,
  council: "PNMC",
  council_number: "N-99881",
});
assert.equal(nurse.service_complete, true);
const driver = await save(users.hospital, {
  ...base,
  name: "Sher Ali",
  gender: "Male",
  cnic: "11101-2345678-3",
  designation_id: designation("Driver"),
  employment_type: "Daily wages",
  bps: null,
  personnel_number: null,
  qualification: "Matric",
  specialization: null,
  council: null,
  council_number: null,
  council_valid_until: null,
  duty_shift: "Rotating",
});
assert.equal(driver.council, null);
assert.equal(driver.service_complete, true);
console.log("PASS each staff group is asked only for the details it needs");

// Same personnel number (in another letter case), different CNIC.
await rejects(
  () =>
    save(users.hospital, {
      ...base,
      name: "Copy",
      cnic: "11101-2345678-9",
      personnel_number: "HF-17-0042",
    }),
  "23505",
);
console.log("PASS a personnel number cannot be registered twice");

// The list gives the summary and filters by staff group.
const all = await rpc(users.hospital, "nwdcms_employee_list", [hospital, "", 1, ""]);
assert.equal(all.total, 3);
assert.equal(all.summary.complete, 3);
assert.equal(all.summary.groups.doctor, 1);
const onlyNurses = await rpc(users.hospital, "nwdcms_employee_list", [hospital, "", 1, "nurse"]);
assert.deepEqual(
  onlyNurses.rows.map((r) => r.name),
  ["Nasreen Bibi"],
);
const byPersonnel = await rpc(users.office, "nwdcms_employee_list", [hospital, "hf-17", 1, ""]);
assert.equal(byPersonnel.total, 1);
await rejects(() => rpc(users.school, "nwdcms_employee_list", [hospital, "", 1, ""]), "42501");
await rejects(
  () => rpc(users.hospital, "nwdcms_employee_list", [hospital, "", 1, "pilot"]),
  "22023",
);
console.log("PASS the directory filters by group and stays within each account's scope");

// Schools keep their own form: no duty shift and no council.
const schoolConfig = await rpc(users.school, "nwdcms_org_configuration", [school]);
const teacher = schoolConfig.designations.find((d) => d.name === "Teacher").id;
const schoolBase = {
  ...base,
  institution_id: school,
  name: "Rahim Ullah",
  gender: "Male",
  cnic: "11101-2345678-4",
  designation_id: teacher,
  personnel_number: null,
  qualification: "B.Ed",
  specialization: "Mathematics",
  council: null,
  council_number: null,
  council_valid_until: null,
  duty_shift: null,
};
assert.equal((await save(users.school, schoolBase)).service_complete, true);
await rejects(
  () => save(users.school, { ...schoolBase, cnic: "11101-2345678-5", duty_shift: "Morning" }),
  "22023",
);
console.log("PASS schools record teachers without hospital-only fields");

// ---------------------------------------------------------------------------
// Classes and students (schema version 13).
// ---------------------------------------------------------------------------
await db.query(
  "insert into nwdcms_private.assignments(office_id,institution_id,district_id,permissions) values($1,$2,$3,nwdcms_private.capabilities('office_manage'))",
  [office, school, district],
);
const today = await scalar("select ((now() at time zone 'Asia/Karachi')::date)::text");
const classSave = (user, input) =>
  rpc(user, "nwdcms_class_save", [
    {
      institution_id: school,
      class_id: null,
      expected_version: 0,
      reason: "Opening a class for this session",
      ...input,
      request_id: request(),
    },
  ]);
const teacherId = (await rpc(users.school, "nwdcms_employee_list", [school, "Rahim", 1, ""]))
  .rows[0].id;
const six = await classSave(users.school, {
  grade: "Class 6",
  section: "a",
  class_teacher_id: teacherId,
  capacity: 2,
  room: "Room 4",
});
assert.equal(six.name, "Class 6 A");
assert.equal(six.class_teacher, "Rahim Ullah");
const seven = await classSave(users.school, { grade: "Class 7", section: "A" });
await rejects(() => classSave(users.school, { grade: "Class 6", section: "A" }), "23505");
await rejects(() => classSave(users.school, { grade: "Class 13" }), "22023");
await rejects(
  () => classSave(users.school, { grade: "Class 8", class_teacher_id: saved.id }),
  "22023",
);
await rejects(() => classSave(users.office, { grade: "Class 8" }), "42501");
await rejects(
  () => classSave(users.hospital, { institution_id: hospital, grade: "Class 8" }),
  "42501",
);
console.log("PASS only the school opens its own classes, with real teachers and unique names");

const studentBase = {
  institution_id: school,
  person_id: null,
  expected_version: 0,
  class_id: six.id,
  name: "Bilal Khan",
  father_name: "Akbar Khan",
  b_form: "11101-7654321-1",
  dob: "2013-02-20",
  gender: "Male",
  admission_number: "adm-2024-001",
  admission_date: "2019-04-01",
  guardian_name: "Akbar Khan",
  guardian_relation: "Father",
  guardian_cnic: "11101-1234567-1",
  guardian_mobile: "0302-1112223",
  address: "Village Muhammad Khel, Datta Khel",
  previous_school: null,
  reason: "Admitting a student",
};
const studentSave = (user, input) =>
  rpc(user, "nwdcms_student_save", [{ ...studentBase, ...input, request_id: request() }]);
const bilal = await studentSave(users.school, {});
assert.equal(bilal.class_name, "Class 6 A");
assert.equal(bilal.admission_number, "ADM-2024-001");
assert.equal(bilal.status, "current");
for (const [change, why] of [
  [{ dob: today }, "a newborn"],
  [{ admission_date: "2013-06-01" }, "admission before the age of two"],
  [{ admission_date: "2999-01-01" }, "a future admission"],
  [{ guardian_relation: "Neighbour" }, "an unknown guardian relation"],
  [{ class_id: crypto.randomUUID() }, "a class of another school"],
  [{ b_form: "11111-1111111-1" }, "a repeated-digit B-Form"],
  [{ address: "" }, "no address"],
]) {
  await rejects(
    () => studentSave(users.school, { ...change, admission_number: "X-" + why.length }),
    "22023",
  ).catch((e) => {
    throw new Error(`Expected rejection for ${why}: ${e.message}`);
  });
}
await rejects(() => studentSave(users.school, { b_form: null, name: "Copy" }), "23505");
await rejects(
  () => studentSave(users.school, { admission_number: "ADM-2", name: "Copy" }),
  "23505",
);
await rejects(() => studentSave(users.office, { admission_number: "ADM-3" }), "42501");
console.log("PASS a student record needs real dates, a class of this school and unique numbers");

const ayesha = await studentSave(users.school, {
  name: "Ayesha Bibi",
  gender: "Female",
  b_form: null,
  admission_number: "ADM-2024-002",
  guardian_relation: "Mother",
  guardian_name: "Zarina Bibi",
  guardian_cnic: null,
});
// Students appear on the daily attendance list under their class.
const roster = await rpc(users.school, "nwdcms_att_roster", [school, today, "student"]);
assert.deepEqual(roster.rows.map((r) => [r.name, r.class_group]).sort(), [
  ["Ayesha Bibi", "Class 6 A"],
  ["Bilal Khan", "Class 6 A"],
]);
// Moving a student and renaming a class both follow through to attendance.
const moved = await studentSave(users.school, {
  person_id: bilal.id,
  expected_version: 1,
  class_id: seven.id,
  reason: "Promoting to the next class",
});
assert.equal(moved.class_name, "Class 7 A");
await rejects(
  () => studentSave(users.school, { person_id: bilal.id, expected_version: 1 }),
  "P1003",
);
const renamed = await classSave(users.school, {
  class_id: six.id,
  expected_version: 1,
  grade: "Class 6",
  section: "B",
  class_teacher_id: teacherId,
  capacity: 2,
  room: "Room 4",
});
assert.equal(renamed.name, "Class 6 B");
assert.equal(
  await scalar("select class_group from nwdcms_private.att_people where id=$1", [ayesha.id]),
  "Class 6 B",
);
await rejects(
  () =>
    classSave(users.school, {
      class_id: six.id,
      expected_version: 2,
      grade: "Class 6",
      section: "B",
      active: false,
    }),
  "22023",
);
console.log("PASS class moves and renames carry through to the attendance list");

const statusChange = (user, input) =>
  rpc(user, "nwdcms_student_status", [
    { reason: "Recording that the student left", ...input, request_id: request() },
  ]);
const left = await statusChange(users.school, {
  person_id: ayesha.id,
  expected_version: 1,
  action: "leave",
  leaving_date: today,
  leaving_reason: "Transferred to another school",
});
assert.equal(left.status, "left");
await rejects(
  () => studentSave(users.school, { ...studentBase, person_id: ayesha.id, expected_version: 2 }),
  "22023",
);
const back = await statusChange(users.school, {
  person_id: ayesha.id,
  expected_version: 2,
  action: "readmit",
  reason: "Re-admitting the student",
});
assert.equal(back.status, "current");
await rejects(
  () =>
    statusChange(users.office, {
      person_id: ayesha.id,
      expected_version: 3,
      action: "leave",
      leaving_date: today,
      leaving_reason: "Left school",
    }),
  "42501",
);
console.log("PASS a student can leave and be re-admitted, keeping the record");

const studentList = (user, args) =>
  rpc(
    user,
    "nwdcms_student_list",
    [school, null, "", "current", 1].map((v, i) => args[i] ?? v),
  );
const everyone = await studentList(users.school, []);
assert.equal(everyone.total, 2);
assert.deepEqual(
  { boys: everyone.summary.boys, girls: everyone.summary.girls },
  { boys: 1, girls: 1 },
);
assert.equal((await studentList(users.school, [school, seven.id])).total, 1);
assert.equal((await studentList(users.office, [school, null, "adm-2024-002"])).total, 1);
const classes = await rpc(users.office, "nwdcms_school_classes", [school]);
assert.equal(classes.can_manage, false);
assert.deepEqual(
  classes.classes.map((c) => [c.name, c.students]),
  [
    ["Class 6 B", 1],
    ["Class 7 A", 1],
  ],
);
await rejects(
  () => rpc(users.hospital, "nwdcms_student_list", [school, null, "", "current", 1]),
  "42501",
);
await rejects(() => rpc(users.school, "nwdcms_school_classes", [hospital]), "42501");
console.log(
  "PASS student lists filter by class and status; offices read, other institutions cannot",
);

// ---------------------------------------------------------------------------
// People added through the new forms can be marked and sent the same day.
// ---------------------------------------------------------------------------
for (const [user, tenant, expected] of [
  [users.hospital, hospital, 3],
  [users.school, school, 3],
]) {
  const people = (
    await db.query(
      "select id,person_type,class_group from nwdcms_private.att_people where institution_id=$1 and inactive_from is null order by name",
      [tenant],
    )
  ).rows;
  assert.equal(people.length, expected);
  const staffRoster = await rpc(user, "nwdcms_att_roster", [tenant, today, "staff"]);
  const studentRoster = await rpc(user, "nwdcms_att_roster", [tenant, today, "student"]);
  assert.equal(staffRoster.total + studentRoster.total, expected);
  const saved = await rpc(user, "nwdcms_att_save", [
    {
      institution_id: tenant,
      attendance_date: today,
      rows: people.map((p, i) => ({
        person_id: p.id,
        expected_version: 0,
        status: i === 0 ? "late" : "present",
        check_in: i === 0 ? "08:40" : "08:00",
        check_out: null,
        leaves_next_day: false,
        remarks: null,
      })),
      reason: "Initial attendance entry",
      request_id: request(),
    },
  ]);
  assert.equal(saved.saved, expected);
  const day = await scalar(
    "select updated_at::text from nwdcms_private.att_days where institution_id=$1 and attendance_date=$2::date",
    [tenant, today],
  );
  const sent = await rpc(user, "nwdcms_att_send", [
    {
      institution_id: tenant,
      attendance_date: today,
      expected_updated_at: day,
      reason: "Sending the complete day",
      request_id: request(),
    },
  ]);
  assert.equal(sent.state, "submitted");
  assert.equal(sent.marked, expected);
}
// Marks keep the class the student was in on the day.
assert.deepEqual(
  (
    await db.query(
      "select person_name,class_group from nwdcms_private.att_marks where person_type='student' order by person_name",
    )
  ).rows,
  [
    { person_name: "Ayesha Bibi", class_group: "Class 6 B" },
    { person_name: "Bilal Khan", class_group: "Class 7 A" },
  ],
);
console.log("PASS newly registered staff and admitted students are marked and sent the same day");
