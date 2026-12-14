import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { SCHOOL_SOURCE } from "../src/data/schools-source.ts";
import { HEALTH_SOURCE, HEALTH_STAFF_SOURCE } from "../src/data/health-source.ts";
import { SUB_DIVISION_OF_TEHSIL, FEMALE_SECTION_CATEGORIES } from "../src/data/health-types.ts";

// Offline, deterministic preparation only. No Auth API calls, passwords or guessed office grants.
const root = resolve(import.meta.dirname, "..");
const schoolFile = "Pattern for Schools Data-DEO(M)-NW-28.11.2026-FNL.xlsx";
const healthFile =
  "NWTD HEALTH FACILITY LIST FUNCATIONAL AND NON-FUNCTIONAL AND SUB DIVIATION.xlsx";
const hash = async (name: string) =>
  createHash("sha256")
    .update(await readFile(resolve(root, "src/data", name)))
    .digest("hex");
const rows = [
  ...SCHOOL_SOURCE.map((row) => ({
    source_key: `school:${row.source}:${row.serial}`,
    external_id: `SCH-${row.emis ?? `GF${row.serial}`}`,
    kind: "school",
    name: row.name,
    code: row.emis,
    username: `sch-${(row.emis ?? `gf${row.serial}`).toLowerCase()}`,
    section: row.gender === "Girls" ? "Female" : "Male",
    sub_division: row.tehsil ? SUB_DIVISION_OF_TEHSIL[row.tehsil] : null,
    tehsil: row.tehsil,
    location: row.village,
    operational: row.status === "Functional",
    source_file: schoolFile,
    source_serial: row.serial,
    source_record: row,
  })),
  ...HEALTH_SOURCE.map((row) => ({
    source_key: `health:${row.serial}`,
    external_id: `HF-${row.code ?? `HF${String(row.serial).padStart(3, "0")}`}`,
    kind: "hospital",
    name: row.name,
    code: row.code,
    username: `hf-${(row.code ?? `hf${String(row.serial).padStart(3, "0")}`).toLowerCase()}`,
    section:
      row.type == null
        ? "Unspecified"
        : FEMALE_SECTION_CATEGORIES.includes(row.type)
          ? "Female"
          : "Male",
    sub_division: row.subDivision,
    tehsil: row.tehsil,
    location: row.unionCouncil,
    operational: row.status === "Functional",
    source_file: healthFile,
    source_serial: row.serial,
    source_record: row,
  })),
];
for (const field of ["username", "external_id", "source_key"] as const) {
  if (new Set(rows.map((row) => row[field])).size !== rows.length)
    throw new Error(`Duplicate ${field}; reconcile before importing.`);
}
if (
  rows.length !== 1280 ||
  rows.some((row) => !/^[a-z0-9][a-z0-9._-]{1,62}[a-z0-9]$/.test(row.username))
)
  throw new Error("Unexpected source count or username; review required.");
const manifest = {
  version: 1,
  district: "North Waziristan",
  source_hashes: {
    schools: await hash("schools-source.ts"),
    health: await hash("health-source.ts"),
  },
  rows,
  bootstrap_username: "nwd-dc",
};
const directory = resolve(root, "private/onboarding");
await mkdir(directory, { recursive: true });
await writeFile(
  resolve(directory, "health-staff.json"),
  JSON.stringify(HEALTH_STAFF_SOURCE, null, 2) + "\n",
  { mode: 0o600 },
);
await writeFile(resolve(directory, "institutions.json"), JSON.stringify(manifest, null, 2) + "\n", {
  mode: 0o600,
});
await writeFile(
  resolve(directory, "institution-usernames.csv"),
  "source_key,type,code,institution,username\n" +
    rows
      .map((row) =>
        [row.source_key, row.kind, row.code ?? "", row.name, row.username]
          .map((value) => '"' + String(value).replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\n") +
    "\n",
  { mode: 0o600 },
);
console.log(
  `Prepared ${SCHOOL_SOURCE.length} schools and ${HEALTH_SOURCE.length} health facilities in private/onboarding. No accounts created and no passwords generated. Office assignments require explicit administrator review.`,
);
