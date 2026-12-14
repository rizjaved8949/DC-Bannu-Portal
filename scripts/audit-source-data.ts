import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve, relative } from "node:path";
import assert from "node:assert/strict";
import { SCHOOL_SOURCE } from "../src/data/schools-source.ts";
import { HEALTH_SOURCE, HEALTH_STAFF_SOURCE } from "../src/data/health-source.ts";

// Read-only audit: never runs the register generators or imports simulated detail.
const root = resolve(import.meta.dirname, "..");
const paths = ["src/data/schools-source.ts", "src/data/health-source.ts"];
for (const directory of ["New Data", "Schools data"]) {
  for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
    if (entry.isFile() && /\.(xlsx|pptx)$/i.test(entry.name))
      paths.push(`${directory}/${entry.name}`);
  }
}
const files = [];
for (const path of paths.sort()) {
  const bytes = await readFile(resolve(root, path));
  files.push({
    path,
    bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
}
const manifest = {
  version: 1,
  note: "Read-only source snapshots. No simulated personnel or attendance is eligible for production import.",
  totals: {
    schools: SCHOOL_SOURCE.length,
    schoolBoys: SCHOOL_SOURCE.filter((row) => row.gender === "Boys").length,
    schoolGirls: SCHOOL_SOURCE.filter((row) => row.gender === "Girls").length,
    schoolsFunctional: SCHOOL_SOURCE.filter((row) => row.status === "Functional").length,
    healthFacilities: HEALTH_SOURCE.length,
    healthFunctional: HEALTH_SOURCE.filter((row) => row.status === "Functional").length,
    healthStaff: HEALTH_STAFF_SOURCE.length,
    healthStaffUnmatched: HEALTH_STAFF_SOURCE.filter((row) => row.facilitySerial == null).length,
  },
  files,
};
if (process.argv[2] === "--check") {
  const baseline = JSON.parse(
    await readFile(resolve(root, "docs/source-data-manifest.json"), "utf8"),
  );
  assert.deepEqual(
    manifest,
    baseline,
    "Government source files or generated registers changed; review the source manifest before any import.",
  );
  console.log(
    `Source preservation verified: ${manifest.totals.schools} schools, ${manifest.totals.healthFacilities} health facilities, ${manifest.totals.healthStaff} HR rows; ${files.length} file hashes match.`,
  );
} else if (process.argv.length === 2) {
  console.log(JSON.stringify(manifest, null, 2));
} else {
  throw new Error(`Usage: node ${relative(root, import.meta.filename)} [--check]`);
}
