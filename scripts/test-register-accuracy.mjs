import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function testRegisterAccuracy({ db, as, rpc, denied, uid, other, maleUser, school }) {
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/202612150009_register_accuracy.sql", import.meta.url),
      "utf8",
    ),
  );
  const run = (user, name, args = []) => as("authenticated", user, () => rpc(name, args));
  const before = await run(uid, "nwdcms_read_institution", [school.id]);
  {
    const source = {
      name: "Repeated profile",
      designation: "Source role",
      facilityName: school.name,
      facilitySerial: 1,
      contact: null,
      subDivision: "Mirali",
      tehsil: "Mirali",
    };
    for (const serial of [9001, 9002])
      await db.query(
        "insert into nwdcms_private.staff_register(district_id,source_serial,institution_id,name,designation,source_record) values($1,$2,$3,$4,$5,$6)",
        [
          before.district_id,
          serial,
          school.id,
          source.name,
          source.designation,
          { ...source, serial },
        ],
      );
    // A matching name with another designation is a different profile and stays separate.
    await db.query(
      "insert into nwdcms_private.staff_register(district_id,source_serial,institution_id,name,designation,source_record) values($1,9003,$2,$3,$4,$5)",
      [
        before.district_id,
        school.id,
        source.name,
        "Another source role",
        { ...source, designation: "Another source role", serial: 9003 },
      ],
    );
    const staff = await run(other, "nwdcms_staff_view", [{ search: "Repeated profile" }, 1, 10]);
    assert.equal(staff.total, 2);
    assert.equal(staff.source_total, 3);
    assert.equal(staff.repeated_rows, 1);
    assert.equal(staff.linked, 2);
    assert.equal(staff.unmatched, 0);
    assert.deepEqual(
      staff.rows
        .find((row) => row.designation === source.designation)
        .source_rows.map((row) => row.serial),
      [9001, 9002],
    );
    const overview = await run(other, "nwdcms_register_view", [{ search: school.name }, 1, 10]);
    assert.equal(overview.snapshot.staff_source_rows, 3);
    assert.equal(overview.snapshot.staff_profiles, 2);
    assert.equal(overview.snapshot.repeated_staff_rows, 1);
    const none = await run(other, "nwdcms_register_view", [
      { search: "Does not match any institution" },
      1,
      10,
    ]);
    assert.equal(none.total, 0);
    assert.equal(none.snapshot.staff_profiles, 0);
    assert.equal(none.snapshot.staff_source_rows, 0);
    const outside = await run(maleUser, "nwdcms_staff_view", [
      { search: "Repeated profile" },
      1,
      10,
    ]);
    assert.equal(outside.source_total, 0);
    assert.deepEqual(outside.rows, []);
    assert.equal(
      (await run(other, "nwdcms_staff_view", [{ search: "no-such-person" }, 1, 10])).linked,
      0,
    );
    await assert.rejects(
      () => run(uid, "nwdcms_register_view", [{ role: "dc" }, 1, 10]),
      (e) => e.code === "22023",
    );
    await denied(() => as("anon", null, () => rpc("nwdcms_staff_view", [{}, 1, 10])));
    await denied(() => as("anon", null, () => rpc("nwdcms_register_view", [{}, 1, 10])));
    assert.deepEqual(await run(uid, "nwdcms_read_institution", [school.id]), before);
  }
  console.log(
    "PASS filtered employee totals, grouped identical source copies, distinct same-name roles, zero-result totals, office isolation and unchanged source records",
  );
}
