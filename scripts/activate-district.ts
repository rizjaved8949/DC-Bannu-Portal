import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { districtApi } from "./admin-api.ts";

if (!process.argv.includes("--apply")) {
  console.log(
    "Dry run: imports the reviewed register, creates Male/Female Administrative Offices and persists explicit DC-approved assignments. Unspecified classifications remain with the DC. No changes applied.",
  );
  process.exit(0);
}
const root = resolve(import.meta.dirname, "..");
const manifest = JSON.parse(
  await readFile(resolve(root, "private/onboarding/institutions.json"), "utf8"),
);
if (manifest.rows.length !== 1280 || manifest.district !== "North Waziristan")
  throw new Error("Review the source manifest first.");
const { api, districtId, close } = await districtApi();
const stableId = (name: string) => {
  const h = createHash("sha256")
    .update(districtId + name)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const directory = z
  .object({
    rows: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          kind: z.string(),
          section: z.string(),
          office_id: z.uuid().nullable(),
          account_id: z.uuid().nullable(),
          suggested_username: z.string(),
        })
        .passthrough(),
    ),
    total: z.number(),
  })
  .passthrough();
const offices: Record<
  string,
  { id: string; username: string; password: string | null; name: string }
> = {};
const output = resolve(root, "private/credentials/offices.json");
try {
  Object.assign(offices, JSON.parse(await readFile(output, "utf8")));
} catch (error) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
}
try {
  const importId = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
  for (let offset = 0; offset < manifest.rows.length; offset += 50) {
    await api("/api/admin/import", {
      district_id: districtId,
      import_id: importId,
      records: manifest.rows.slice(offset, offset + 50),
    });
    if (offset % 250 === 0)
      console.log(`Register import: ${Math.min(offset + 50, 1280)}/1280 records confirmed.`);
  }
  console.log("All 1280 original institution records imported; no preview attendance copied.");
  for (const section of ["Male", "Female"]) {
    const name = `${section} Administrative Office`;
    const result = z
      .object({ office: z.object({ id: z.uuid(), account_id: z.uuid().nullable() }).passthrough() })
      .parse(
        await api("/api/admin/offices", {
          district_id: districtId,
          name,
          section,
          sub_division: null,
          management: "manage",
          reason: "Initial DC setup of the designated administrative office",
          request_id: stableId("office-" + section),
        }),
      );
    if (!offices[section]) {
      if (result.office.account_id)
        throw new Error(
          "An office account exists without a local credential record. Recover it through an audited reset; no password was overwritten.",
        );
      const created = z
        .object({
          account: z.object({ username: z.string() }).passthrough(),
          temporary_password: z.string(),
        })
        .parse(
          await api("/api/admin/accounts", {
            tenant_id: result.office.id,
            username: section.toLowerCase() + "-office",
            display_name: name,
            reason: "Issue the initial designated office login",
            request_id: randomUUID(),
          }),
        );
      offices[section] = {
        id: result.office.id,
        name,
        username: created.account.username,
        password: created.temporary_password,
      };
      await mkdir(resolve(root, "private/credentials"), { recursive: true });
      await writeFile(output, JSON.stringify(offices, null, 2) + "\n", { mode: 0o600 });
    }
  }
  console.log(
    "Male and Female Administrative Office accounts confirmed; credentials saved privately.",
  );
  let assigned = 0,
    pending = 0;
  for (const kind of ["school", "hospital"]) {
    for (let page = 1; ; page++) {
      const data = directory.parse(await api(`/api/admin/tenants?kind=${kind}&page=${page}`));
      for (let start = 0; start < data.rows.length; start += 4) {
        await Promise.all(
          data.rows.slice(start, start + 4).map(async (tenant) => {
            const office = offices[tenant.section];
            if (!office) {
              pending++;
              return;
            }
            if (tenant.office_id !== office.id)
              await api("/api/admin/assignments", {
                institution_id: tenant.id,
                office_id: office.id,
                management: "manage",
                reason: `Initial explicit DC allocation to ${office.name} using the reviewed register; source records preserved`,
                request_id: stableId("allocation-" + tenant.id),
              });
            assigned++;
          }),
        );
      }
      if (page % 5 === 0)
        console.log(
          `Explicit office assignments confirmed: ${assigned}; unspecified awaiting DC review: ${pending}.`,
        );
      if (page * 20 >= data.total) break;
    }
  }
  await writeFile(
    resolve(root, "private/onboarding/activation-status.json"),
    JSON.stringify(
      {
        institutions: 1280,
        assigned,
        unassigned: pending,
        offices: Object.values(offices).map((o) => ({
          id: o.id,
          name: o.name,
          username: o.username,
        })),
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  console.log(
    `Setup complete: ${assigned} explicit office assignments; ${pending} unspecified health classifications remain DC-managed. No passwords printed.`,
  );
} finally {
  await close();
}
