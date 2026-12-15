import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function testReferenceRegisters({
  db,
  as,
  rpc,
  denied,
  uid,
  other,
  maleUser,
  schoolUser,
  school,
}) {
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/202612150008_reference_registers.sql", import.meta.url),
      "utf8",
    ),
  );
  const run = (user, name, args = []) => as("authenticated", user, () => rpc(name, args));
  const before = await run(uid, "nwdcms_read_institution", [school.id]);
  const district = await run(uid, "nwdcms_browse_register", [{ kind: "school" }, 1, 10]);
  assert(district.total >= 1);
  assert.equal(district.page_size, 10);
  assert(district.rows.some((row) => row.id === school.id));
  assert.equal(district.snapshot.total, district.total);
  const own = await run(schoolUser, "nwdcms_browse_register", [{}, 1, 10]);
  assert.equal(own.total, 1);
  assert.equal(own.rows[0].id, school.id);
  const outside = await run(maleUser, "nwdcms_browse_register", [{}, 1, 10]);
  assert.equal(outside.total, 0);
  assert.deepEqual(outside.rows, []);
  assert.deepEqual(outside.facets, { sub_division: [], tehsil: [], category: [] });
  assert.equal(outside.snapshot.students, null);
  assert.equal(outside.snapshot.teachers, null);
  assert.deepEqual(outside.snapshot.posts, []);
  assert.equal(
    (await run(uid, "nwdcms_browse_register", [{ tehsil: "No such tehsil" }, 1, 10])).total,
    0,
  );
  assert.equal(
    (await run(uid, "nwdcms_browse_register", [{ kind: "school", search: school.name }, 1, 10]))
      .rows[0].id,
    school.id,
  );
  assert.equal(
    (await run(other, "nwdcms_browse_register", [{ kind: "school" }, 1, 10])).rows[0].id,
    school.id,
  );
  for (const args of [
    [{ role: "dc" }, 1, 10],
    [{ section: "Mixed" }, 1, 10],
    [{ search: null }, 1, 10],
    [{}, 0, 10],
    [{}, 1, 1000],
  ]) {
    await assert.rejects(
      () => run(uid, "nwdcms_browse_register", args),
      (e) => e.code === "22023",
    );
  }
  const staff = await run(uid, "nwdcms_browse_staff", [{}, 1, 10]);
  assert.equal(staff.total, staff.linked + staff.unmatched);
  const unmatched = await run(other, "nwdcms_browse_staff", [{ match: "unmatched" }, 1, 10]);
  assert.equal(unmatched.total, 0);
  assert.equal(unmatched.unmatched, 0);
  assert.equal((await run(schoolUser, "nwdcms_browse_staff", [{}, 1, 10])).total, 0);
  await denied(() => as("anon", null, () => rpc("nwdcms_browse_register", [{}, 1, 10])));
  await denied(() => as("anon", null, () => rpc("nwdcms_browse_staff", [{}, 1, 10])));
  assert.deepEqual(await run(uid, "nwdcms_read_institution", [school.id]), before);
  console.log(
    "PASS reference registers: scoped analytics/facets, school isolation, unmatched HR privacy, bounded filters and unchanged source records",
  );
}
