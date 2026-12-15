// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { permissionSchema, accessContextSchema } from "@/lib/auth/contracts";

/** Every permission the database can hand out must be known to the client contract.
 * When these drift, nwdcms_access_context fails to parse and the account cannot
 * sign in at all — which is how every non-district login was locked out once. */
describe("permission contract covers the database", () => {
  const dir = join(process.cwd(), "supabase/migrations");
  const migrations = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const latest = migrations
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .reverse()
    .find((sql) => sql.includes("function nwdcms_private.capabilities"));

  it("finds the capabilities function to check against", () => {
    expect(latest).toBeDefined();
  });

  it("knows every permission granted by any role", () => {
    const body = latest!.slice(latest!.indexOf("function nwdcms_private.capabilities"));
    const definition = body.slice(0, body.indexOf("$$;"));
    const granted = new Set(
      [...definition.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1] as string),
    );
    expect(granted.size).toBeGreaterThan(0);
    const known = new Set(permissionSchema.options as readonly string[]);
    const missing = [...granted].filter((p) => !known.has(p)).sort();
    expect(missing, `permissionSchema is missing: ${missing.join(", ")}`).toEqual([]);
  });

  it("accepts a membership carrying the full set of granted permissions", () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const result = accessContextSchema.safeParse({
      schema_version: 1,
      user_id: id,
      display_name: "Institution",
      enabled: true,
      memberships: [
        {
          tenant_id: id,
          tenant_name: "School",
          tenant_kind: "school",
          district_id: id,
          role_code: "institution_manage",
          permissions: permissionSchema.options,
        },
      ],
      assignments: [],
    });
    expect(result.success).toBe(true);
  });
});
