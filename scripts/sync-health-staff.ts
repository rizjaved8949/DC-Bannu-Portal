import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { HEALTH_STAFF_SOURCE } from "../src/data/health-source.ts";
if (!process.argv.includes("--apply")) {
  console.log(`Dry run: ${HEALTH_STAFF_SOURCE.length} exact source HR rows; no changes applied.`);
  process.exit(0);
}
const credentials = JSON.parse(
  await readFile(
    resolve(import.meta.dirname, "../private/credentials/deputy-commissioner.json"),
    "utf8",
  ),
);
const client = createClient(
  process.env["SUPABASE_URL"]!,
  process.env["SUPABASE_PUBLISHABLE_KEY"]!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const login = await client.auth.signInWithPassword({
  email: credentials.username + "@accounts.nwdconnect.invalid",
  password: credentials.password,
});
if (login.error) throw new Error("DC sign-in could not be verified. No source records imported.");
try {
  const context = await client.rpc("nwdcms_access_context");
  if (
    context.error ||
    context.data?.user_id !== login.data.user.id ||
    !context.data.memberships.some(
      (m: { tenant_kind: string; permissions: string[] }) =>
        m.tenant_kind === "district" && m.permissions.includes("personnel.manage"),
    )
  )
    throw new Error("District authority required.");
  let confirmed = 0;
  for (let offset = 0; offset < HEALTH_STAFF_SOURCE.length; offset += 100) {
    const rows = HEALTH_STAFF_SOURCE.slice(offset, offset + 100);
    const result = await client.rpc("nwdcms_import_staff", {
      p_district_id: credentials.district_id,
      p_rows: rows,
    });
    if (result.error || result.data.inserted + result.data.unchanged !== rows.length)
      throw new Error(
        "Source import not confirmed. Existing rows preserved; review before retrying.",
      );
    confirmed += rows.length;
    if (offset % 500 === 0)
      console.log(`Source HR rows confirmed: ${confirmed}/${HEALTH_STAFF_SOURCE.length}`);
  }
  console.log(
    `Confirmed ${confirmed} unchanged source HR rows. Unmatched records remain visible only to the DC. No staff details printed.`,
  );
} finally {
  await client.auth.signOut({ scope: "local" });
}
