import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function testAttendance({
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
}) {
  const oldReports = (
    await as("authenticated", uid, () => rpc("nwdcms_read_reports", [1, "", null]))
  ).total;
  for (const file of ["202612140005_person_attendance.sql", "202612140006_attendance_reads.sql"])
    await db.exec(
      await readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8"),
    );
  const run = (user, name, input) =>
    as("authenticated", user, () => rpc("nwdcms_att_" + name, input === undefined ? [] : input));
  const fails = (work, code) => assert.rejects(work, (e) => e.code === code);
  const meta = await run(uid, "meta");
  const date = meta.today;
  const names = {
    institution_id: school.id,
    category: "student",
    class_group: "Class 1",
    designation: null,
    people: [
      { name: "Verified student one", identifier: "1" },
      { name: "Verified student two", identifier: "2" },
    ],
    reason: "Register verified names",
    request_id: req(101),
  };
  await denied(() => run(maleUser, "names", [names]));
  assert.equal((await run(schoolUser, "names", [names])).added, 2);
  assert.equal((await run(schoolUser, "names", [names])).added, 2);
  let roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(roster.total, 2);
  assert.equal(roster.rows[0].status, null);
  assert.equal(roster.can_manage_names, true);
  await denied(() => run(maleUser, "roster", [school.id, date, "student", null, "", 1, false]));
  const [a, b] = roster.rows;
  const save = (rows, n, extra = {}) => ({
    institution_id: school.id,
    attendance_date: date,
    rows,
    reason: "Initial attendance entry",
    correction_confirmed: false,
    request_id: req(n),
    ...extra,
  });
  const row = (p, status = "present", version = 0, extra = {}) => ({
    person_id: p.id,
    expected_version: version,
    status,
    check_in: null,
    check_out: null,
    leaves_next_day: false,
    remarks: "",
    ...extra,
  });
  await fails(() => run(schoolUser, "save", [save([row(a), row(a)], 102)]), "22023");
  assert.equal((await run(uid, "summary", [date])).marked, 0);
  await fails(
    () => run(schoolUser, "save", [save([row(a, "absent", 0, { check_in: "08:00" })], 103)]),
    "22023",
  );
  await fails(
    () =>
      run(schoolUser, "save", [
        save([row(a, "present", 0, { check_in: "22:00", check_out: "06:00" })], 104),
      ]),
    "22023",
  );
  await run(schoolUser, "save", [
    save(
      [row(a, "present", 0, { check_in: "22:00", check_out: "06:00", leaves_next_day: true })],
      105,
    ),
  ]);
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(roster.day.marked, 1);
  assert.equal(roster.day.absent, 0);
  assert.equal(roster.rows[0].check_in, "22:00");
  const send = (n, d = roster.day) => ({
    institution_id: school.id,
    attendance_date: date,
    expected_updated_at: d.updated_at,
    reason: "Confirm all daily attendance",
    request_id: req(n),
  });
  await fails(() => run(schoolUser, "send", [send(106)]), "P1001");
  await fails(() => run(schoolUser, "save", [save([row(a, "absent", 0)], 107)]), "P1003");
  await fails(() => run(schoolUser, "save", [save([row(a, "absent", 1)], 108)]), "P1002");
  await run(schoolUser, "save", [save([row(b, "holiday")], 109)]);
  await fails(() => run(schoolUser, "send", [send(110)]), "P1003");
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  const sent = await run(schoolUser, "send", [send(111)]);
  assert.equal(sent.state, "submitted");
  await run(schoolUser, "save", [
    save([row(a, "late", 1)], 112, {
      correction_confirmed: true,
      reason: "Correct late arrival after checking",
    }),
  ]);
  let requests = await run(other, "requests", ["pending", 1, null]);
  assert.equal(requests.total, 1);
  assert.equal(requests.rows[0].before_value.status, "present");
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(roster.rows[0].status, "present");
  assert.equal(roster.rows[0].pending_change, true);
  await denied(() =>
    run(schoolUser, "decide_change", [
      {
        change_id: requests.rows[0].id,
        decision: "approved",
        reason: "Verified with school office",
        request_id: req(113),
      },
    ]),
  );
  await run(other, "decide_change", [
    {
      change_id: requests.rows[0].id,
      decision: "approved",
      reason: "Verified with school office",
      request_id: req(113),
    },
  ]);
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(roster.rows[0].status, "late");
  assert.equal(roster.rows[0].version, 2);
  const mark = roster.rows[0];
  const history = await run(uid, "history", [mark.mark_id, 1]);
  assert.equal(history.total, 2);
  assert.equal(history.rows[0].before_value.status, "present");
  assert.equal(history.rows[0].after_value.status, "late");
  await denied(() =>
    run(other, "remove_restore", [
      {
        mark_id: mark.mark_id,
        expected_version: 2,
        action: "remove",
        reason: "Duplicate entry checked",
        request_id: req(114),
      },
    ]),
  );
  await run(uid, "remove_restore", [
    {
      mark_id: mark.mark_id,
      expected_version: 2,
      action: "remove",
      reason: "Duplicate entry checked",
      request_id: req(114),
    },
  ]);
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(roster.day.marked, 1);
  assert.equal(roster.rows[0].deleted, true);
  await run(uid, "remove_restore", [
    {
      mark_id: mark.mark_id,
      expected_version: 3,
      action: "restore",
      reason: "Restore original attendance",
      request_id: req(115),
    },
  ]);
  await fails(
    () =>
      as("authenticated", uid, () =>
        db.query("update nwdcms_private.att_changes set reason=$1", ["tampered"]),
      ),
    "42501",
  );
  await denied(() =>
    as("authenticated", maleUser, () => rpc("nwdcms_att_history", [mark.mark_id, 1])),
  );
  assert.equal(
    (await as("authenticated", maleUser, () => db.query("select * from nwdcms_private.att_marks")))
      .rows.length,
    0,
  );
  await denied(() => as("anon", null, () => rpc("nwdcms_att_meta")));
  await denied(() => as("authenticated", schoolUser, () => rpc("nwdcms_submit_report", [{}])));
  assert.equal(
    (await as("authenticated", uid, () => rpc("nwdcms_read_reports", [1, "", null]))).total,
    oldReports,
  );
  assert.equal((await as("authenticated", uid, () => rpc("nwdcms_read_staff", ["", 1]))).total, 1);
  await run(schoolUser, "archive_name", [
    { person_id: a.id, reason: "Transferred after today", request_id: req(116) },
  ]);
  assert.equal(
    (await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false])).total,
    2,
  );
  await fails(
    () =>
      run(schoolUser, "names", [
        { ...names, category: "doctor", class_group: null, request_id: req(117) },
      ]),
    "22023",
  );
  const summary = await run(uid, "summary", [date]);
  assert.equal(summary.listed, 2);
  assert.equal(summary.marked, 2);
  assert.equal(summary.absent, 0);
  assert.equal((await run(maleUser, "summary", [date])).listed, 0);
  const nextDate = await scalar("select ((now() at time zone 'Asia/Karachi')::date+1)::text");
  await fails(
    () => run(schoolUser, "save", [{ ...save([row(b)], 118), attendance_date: nextDate }]),
    "P1005",
  );
  // All seven statuses are stored individually, rather than reduced to binary totals.
  for (const [index, status] of [
    "present",
    "absent",
    "late",
    "leave",
    "half_day",
    "on_duty",
    "holiday",
  ].entries()) {
    const current = (
      await run(other, "roster", [school.id, date, "student", null, "", 1, false])
    ).rows.find((p) => p.id === b.id);
    await run(other, "save", [
      save([row(b, status, current.version)], 120 + index, {
        correction_confirmed: true,
        reason: "Officer checked actual daily status",
      }),
    ]);
    assert.equal(
      (await run(other, "roster", [school.id, date, "student", null, "", 1, false])).rows.find(
        (p) => p.id === b.id,
      ).status,
      status,
    );
  }
  roster = await run(schoolUser, "roster", [school.id, date, "student", null, "", 1, false]);
  await run(schoolUser, "send", [send(130)]);
  roster = await run(other, "roster", [school.id, date, "student", null, "", 1, false]);
  const staleReview = {
    day_id: roster.day.id,
    expected_updated_at: roster.day.updated_at,
    decision: "verified",
    reason: "Checked the full day attendance",
    request_id: req(131),
  };
  const latestB = roster.rows.find((p) => p.id === b.id);
  await run(other, "save", [
    save([row(b, "on_duty", latestB.version)], 132, {
      correction_confirmed: true,
      reason: "Verified external official duty",
    }),
  ]);
  await fails(() => run(other, "review", [staleReview]), "P1003");
  roster = await run(other, "roster", [school.id, date, "student", null, "", 1, false]);
  assert.equal(
    (
      await run(other, "review", [
        { ...staleReview, expected_updated_at: roster.day.updated_at, request_id: req(133) },
      ])
    ).review_state,
    "verified",
  );
  await run(schoolUser, "names", [
    {
      ...names,
      category: "teacher",
      class_group: null,
      people: [{ name: "Verified new teacher", identifier: "staff-new" }],
      request_id: req(134),
    },
  ]);
  const staffList = await run(schoolUser, "roster", [school.id, date, "staff", null, "", 1, false]);
  assert.equal(staffList.day.state, "draft");
  assert.equal(staffList.day.total, 3);
  assert.equal(staffList.day.marked, 2);
  await fails(() => run(schoolUser, "send", [send(135, staffList.day)]), "P1001");
  await run(schoolUser, "save", [save([row(staffList.rows[0])], 136)]);
  assert.equal((await run(schoolUser, "days", [date, date, school.id, 1])).rows[0].marked, 3);
  assert.equal((await run(maleUser, "days", [date, date, null, 1])).total, 0);
  assert.equal((await run(schoolUser, "history", [latestB.mark_id, 1])).total, 9);
  console.log(
    "PASS named attendance, explicit scope/RLS, manual times, no automatic absences, complete submission, stale writes, approved corrections, immutable history and recoverable removal; uploaded records retained",
  );
}
