import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { AuthConfig } from "@/lib/auth/config.server";

export class AdminFailure extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function newAccountPassword(): string {
  return `Nwd!7-${randomBytes(24).toString("base64url")}`;
}

/** Privileged client is restricted to Supabase Auth administration, NEVER tenant table queries. */
export function createAuthAdministrator(
  config: AuthConfig,
  env: Record<string, string | undefined> = process.env,
) {
  const key = env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  let valid = /^sb_secret_[A-Za-z0-9_-]+$/.test(key);
  if (!valid && key.split(".").length === 3) {
    try {
      valid =
        JSON.parse(Buffer.from(key.split(".")[1]!, "base64url").toString("utf8")).role ===
        "service_role";
    } catch {
      valid = false;
    }
  }
  if (!valid)
    throw new AdminFailure(
      "provisioning_not_configured",
      503,
      "Account creation is awaiting administrator setup.",
    );
  return createClient(config.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth.admin;
}
export type AuthAdministrator = ReturnType<typeof createAuthAdministrator>;
