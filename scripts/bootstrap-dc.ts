import { createClient } from "@supabase/supabase-js";
import { newAccountPassword } from "../src/lib/admin/password.server.ts";
import { mkdir, access, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

const username = "nwd-dc";
if (!process.argv.includes("--apply")) {
  console.log(
    `Prepared initial DC username: ${username}. No account was created. After the database setup and server secret are configured, run npm run bootstrap:dc -- --apply.`,
  );
  process.exit(0);
}
const url = process.env["SUPABASE_URL"] ?? "";
const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
let privileged = /^sb_secret_[A-Za-z0-9_-]+$/.test(key);
if (!privileged && key.split(".").length === 3) {
  try {
    privileged =
      JSON.parse(Buffer.from(key.split(".")[1]!, "base64url").toString("utf8")).role ===
      "service_role";
  } catch {
    privileged = false;
  }
}
if (!privileged || !url.startsWith("https://"))
  throw new Error(
    "Configure the server-only Supabase Auth administrator key in the server environment before bootstrapping. Do not paste it into chat.",
  );
const directory = resolve(import.meta.dirname, "../private/credentials");
const output = resolve(directory, "deputy-commissioner.json");
try {
  await access(output);
  throw new Error("DC credentials already exist locally. They will not be overwritten.");
} catch (error) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
}
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const preparation = await client.rpc("nwdcms_prepare_dc_bootstrap", {
  p_username: username,
  p_district_name: "North Waziristan",
});
if (preparation.error)
  throw new Error(
    "DC bootstrap is not ready. Apply and verify the account database migration first.",
  );
const reservation = z
  .object({
    reservation_id: z.uuid(),
    district_id: z.uuid(),
    username: z.literal("nwd-dc"),
    state: z.literal("reserved"),
  })
  .strict()
  .parse(preparation.data);
const password = newAccountPassword("district");
const created = await client.auth.admin.createUser({
  email: `${username}@accounts.nwdconnect.invalid`,
  password,
  email_confirm: true,
  user_metadata: { display_name: "Deputy Commissioner" },
  app_metadata: { nwdcms_bootstrap: reservation.reservation_id },
});
if (created.error || !created.data.user)
  throw new Error("The DC Auth account could not be created. Existing accounts were not changed.");
const completed = await client.rpc("nwdcms_complete_dc_bootstrap", {
  p_reservation_id: reservation.reservation_id,
  p_auth_user_id: created.data.user.id,
});
if (completed.error)
  throw new Error(
    "The DC Auth account exists but its access setup could not be confirmed. Do not deploy; have the database administrator reconcile the audited bootstrap reservation. No existing user was deleted or reset.",
  );
const confirmation = z
  .object({
    account_id: z.uuid(),
    tenant_id: z.uuid(),
    username: z.literal("nwd-dc"),
    active: z.literal(true),
  })
  .strict()
  .parse(completed.data);
if (
  confirmation.account_id !== created.data.user.id ||
  confirmation.tenant_id !== reservation.district_id
)
  throw new Error(
    "The bootstrap confirmation does not match the reserved DC identity. Reconcile in Lovable before continuing.",
  );
await mkdir(directory, { recursive: true });
await writeFile(
  output,
  JSON.stringify(
    { username, password, district_id: reservation.district_id, account_id: created.data.user.id },
    null,
    2,
  ) + "\n",
  { flag: "wx", mode: 0o600 },
);
console.log(
  "DC account provisioned. Its unique password was saved privately in private/credentials/deputy-commissioner.json and was not printed. This file is Git-ignored.",
);
