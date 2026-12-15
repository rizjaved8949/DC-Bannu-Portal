import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function testDistrictOperations({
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
}) {
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/202612150007_district_operations.sql", import.meta.url),
      "utf8",
    ),
  );
  const run = (user, name, args = []) => as("authenticated", user, () => rpc(name, args));
  const create = {
    institution_id: school.id,
    title: "Verified facilities issue",
    description: "Source institution requires a verified facilities repair.",
    category: "Facilities",
    priority: "High",
    owner: null,
    reason: "Register verified institution issue",
    request_id: req(201),
  };
  const source = await run(uid, "nwdcms_read_institution", [school.id]);
  await denied(() => run(maleUser, "nwdcms_create_complaint", [create]));
  await denied(() => run(schoolUser, "nwdcms_create_complaint", [create]));
  const complaint = await run(other, "nwdcms_create_complaint", [create]);
  assert.equal(complaint.state, "open");
  assert.equal(complaint.version, 1);
  assert.equal((await run(other, "nwdcms_create_complaint", [create])).id, complaint.id);
  assert.equal((await run(uid, "nwdcms_read_complaints", [1, "", null])).total, 1);
  assert.equal(
    (await run(schoolUser, "nwdcms_read_complaints", [1, "", null])).rows[0].can_manage,
    false,
  );
  assert.equal((await run(maleUser, "nwdcms_read_complaints", [1, "", null])).total, 0);
  assert.equal(
    (await as("authenticated", maleUser, () => db.query("select * from nwdcms_private.complaints")))
      .rows.length,
    0,
  );
  const update = {
    complaint_id: complaint.id,
    expected_version: 1,
    state: "resolved",
    owner: "Assigned officer",
    resolution: "",
    reason: "Checked the repair evidence",
    request_id: req(202),
  };
  await denied(() => run(maleUser, "nwdcms_update_complaint", [update]));
  await assert.rejects(
    () => run(other, "nwdcms_update_complaint", [update]),
    (e) => e.code === "22023",
  );
  const resolved = await run(other, "nwdcms_update_complaint", [
    { ...update, resolution: "Facilities repair completed and checked." },
  ]);
  assert.equal(resolved.version, 2);
  assert.equal(resolved.state, "resolved");
  await assert.rejects(
    () =>
      run(other, "nwdcms_update_complaint", [
        { ...update, state: "in_progress", request_id: req(203) },
      ]),
    (e) => e.code === "P1003",
  );
  const history = await run(uid, "nwdcms_complaint_history", [complaint.id, 1]);
  assert.equal(history.total, 2);
  assert.equal(history.rows[0].before_state, "open");
  assert.equal(history.rows[0].after_state, "resolved");
  await denied(() => run(maleUser, "nwdcms_complaint_history", [complaint.id, 1]));
  await assert.rejects(
    () => db.query("update nwdcms_private.complaint_changes set reason=$1", ["tampered"]),
    (e) => e.code === "42501",
  );
  assert.deepEqual(await run(uid, "nwdcms_read_institution", [school.id]), source);
  await denied(() => as("anon", null, () => rpc("nwdcms_read_complaints", [1, "", null])));
  const meta = await run(uid, "nwdcms_att_meta");
  let roster = await run(schoolUser, "nwdcms_att_roster", [
    school.id,
    meta.today,
    "staff",
    null,
    "",
    1,
    false,
  ]);
  assert.equal(
    (await run(uid, "nwdcms_att_review_days", [meta.today, meta.today, null, 1])).total,
    0,
  );
  await run(schoolUser, "nwdcms_att_send", [
    {
      institution_id: school.id,
      attendance_date: meta.today,
      expected_updated_at: roster.day.updated_at,
      reason: "Confirm complete attendance",
      request_id: req(204),
    },
  ]);
  const pending = await run(other, "nwdcms_att_review_days", [meta.today, meta.today, null, 1]);
  assert.equal(pending.total, 1);
  assert.equal(pending.rows[0].can_review, true);
  assert.equal(
    (await run(maleUser, "nwdcms_att_review_days", [meta.today, meta.today, null, 1])).total,
    0,
  );
  await run(other, "nwdcms_att_review", [
    {
      day_id: pending.rows[0].id,
      expected_updated_at: pending.rows[0].updated_at,
      decision: "verified",
      reason: "Office checked the entire list",
      request_id: req(205),
    },
  ]);
  assert.equal(
    (await run(other, "nwdcms_att_review_days", [meta.today, meta.today, null, 1])).total,
    0,
  );
  console.log(
    "PASS real complaints storage, scoped creation/read/update, required resolution, stale-write denial, immutable history and submitted-only attendance review queue; original records unchanged",
  );
}
