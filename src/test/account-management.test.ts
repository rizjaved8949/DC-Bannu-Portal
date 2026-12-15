// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { AccessContext } from "@/lib/auth/contracts";
import type { RequestSupabase } from "@/lib/auth/supabase.server";
import { usernameAuthIdentifier, usernameSchema } from "@/lib/auth/username";
import type { ManagedTenant } from "@/lib/admin/contracts";
import { canManageTenantAccounts } from "@/lib/admin/permissions";
import { handleAdminRequest } from "@/lib/admin/http.server";
import { AdminFailure, type AuthAdministrator } from "@/lib/admin/provisioning.server";

const district = "10000000-0000-4000-8000-000000000001";
const officeId = "20000000-0000-4000-8000-000000000001";
const schoolId = "30000000-0000-4000-8000-000000000001";
const userId = "40000000-0000-4000-8000-000000000001";
const accountId = "50000000-0000-4000-8000-000000000001";
const requestId = "60000000-0000-4000-8000-000000000001";
const reservationId = "70000000-0000-4000-8000-000000000001";
const otherDistrict = "10000000-0000-4000-8000-000000000002";
const school: ManagedTenant = {
  id: schoolId,
  district_id: district,
  name: "Source school",
  kind: "school",
  code: "12345",
  section: "Female",
  sub_division: null,
  tehsil: null,
  office_id: officeId,
  office_name: "Assigned office",
  account_id: null,
  username: null,
  account_active: null,
  suggested_username: "sch-12345",
};
const office: ManagedTenant = {
  ...school,
  id: officeId,
  kind: "office",
  name: "Assigned office",
  suggested_username: "office-female",
  office_id: null,
  office_name: null,
};
const principal: AccessContext = {
  schema_version: 1,
  user_id: userId,
  display_name: "District administrator",
  enabled: true,
  memberships: [
    {
      tenant_id: district,
      tenant_name: "District",
      tenant_kind: "district",
      district_id: district,
      role_code: "dc",
      permissions: ["accounts.manage", "institutions.manage", "assignments.manage"],
    },
  ],
  assignments: [],
};
const officer: AccessContext = {
  ...principal,
  memberships: [
    {
      ...principal.memberships[0]!,
      tenant_id: officeId,
      tenant_kind: "office",
      role_code: "office",
      permissions: ["accounts.manage"],
    },
  ],
  assignments: [
    {
      office_id: officeId,
      institution_id: schoolId,
      district_id: district,
      permissions: ["accounts.manage"],
    },
  ],
};
const config = () => ({
  origin: "https://attendance.example",
  supabaseUrl: "https://project.supabase.co",
  publishableKey: "sb_publishable_test",
  secureCookies: true,
});
const input = {
  tenant_id: schoolId,
  username: "sch-12345",
  display_name: "Source school",
  reason: "Create the institution account",
  request_id: requestId,
};
const account = { account_id: accountId, tenant_id: schoolId, username: "sch-12345", active: true };
function fixture(context = principal, target = school) {
  const createUser = vi.fn().mockResolvedValue({ data: { user: { id: accountId } }, error: null });
  const updateUserById = vi
    .fn()
    .mockResolvedValue({ data: { user: { id: accountId } }, error: null });
  const administrator = vi.fn(
    () => ({ createUser, updateUserById }) as unknown as AuthAdministrator,
  );
  const getUser = vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null });
  const rpc = vi.fn(async (name: string) => ({
    error: null,
    data:
      name === "nwdcms_access_context"
        ? context
        : name === "nwdcms_managed_tenant"
          ? target
          : name === "nwdcms_prepare_account_creation" || name === "nwdcms_prepare_password_reset"
            ? {
                reservation_id: reservationId,
                tenant: target,
                username: input.username,
                display_name: input.display_name,
                state: "reserved",
              }
            : name === "nwdcms_list_managed_tenants"
              ? { rows: [target], total: 1, page: 1, page_size: 20 }
              : account,
  }));
  const scope = {
    client: { auth: { getUser }, rpc },
    headers: new Headers(),
  } as unknown as RequestSupabase;
  return {
    createUser,
    updateUserById,
    administrator,
    getUser,
    rpc,
    dependencies: { config, client: () => scope, administrator },
  };
}
function request(path = "accounts", body: unknown = input, origin = config().origin) {
  return new Request(`${config().origin}/api/admin/${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("username credentials", () => {
  it("normalizes usernames without requiring a contact email", () => {
    expect(usernameSchema.parse(" NWD-DC ")).toBe("nwd-dc");
    expect(usernameAuthIdentifier("NWD-DC")).toBe("nwd-dc@accounts.nwdconnect.invalid");
    for (const invalid of [
      "a",
      "test@example.com",
      "school name",
      "-school",
      "school-",
      "x".repeat(65),
    ])
      expect(usernameSchema.safeParse(invalid).success).toBe(false);
  });
});
describe("delegated account permissions", () => {
  it("limits DC authority to its district and protects the bootstrap identity", () => {
    expect(canManageTenantAccounts(principal, school)).toBe(true);
    expect(canManageTenantAccounts(principal, office)).toBe(true);
    expect(canManageTenantAccounts(principal, { ...school, district_id: otherDistrict })).toBe(
      false,
    );
    expect(canManageTenantAccounts(principal, { ...school, id: district, kind: "district" })).toBe(
      false,
    );
  });
  it("requires both office membership and explicit assignment capability", () => {
    expect(canManageTenantAccounts(officer, school)).toBe(true);
    expect(canManageTenantAccounts({ ...officer, assignments: [] }, school)).toBe(false);
    expect(
      canManageTenantAccounts(
        {
          ...officer,
          assignments: [{ ...officer.assignments[0]!, permissions: ["institutions.read"] }],
        },
        school,
      ),
    ).toBe(false);
    expect(
      canManageTenantAccounts(
        {
          ...officer,
          memberships: [{ ...officer.memberships[0]!, permissions: ["institutions.read"] }],
        },
        school,
      ),
    ).toBe(false);
    expect(canManageTenantAccounts(officer, office)).toBe(false);
    expect(canManageTenantAccounts(officer, { ...school, district_id: otherDistrict })).toBe(false);
  });
  it("does not let institutional users provision logins even with an accidental capability", () => {
    const institution = {
      ...principal,
      memberships: [
        { ...principal.memberships[0]!, tenant_id: schoolId, tenant_kind: "school" as const },
      ],
    };
    expect(canManageTenantAccounts(institution, school)).toBe(false);
  });
});
describe("account administration HTTP boundary", () => {
  it.each([principal, officer])(
    "creates a login only after an authorized audited reservation",
    async (context) => {
      const f = fixture(context);
      const response = await handleAdminRequest(request(), f.dependencies);
      expect(response.status).toBe(201);
      const result = await response.json();
      expect(result.account).toEqual(account);
      expect(result.temporary_password).toMatch(/^[A-Z][a-z]+-[A-Z][a-z]+-[A-Z][a-z]+[1-9]!$/);
      expect(result.temporary_password.length).toBeGreaterThanOrEqual(16);
      expect(f.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          email: usernameAuthIdentifier(input.username),
          password: result.temporary_password,
          email_confirm: true,
          app_metadata: { nwdcms_reservation: reservationId },
        }),
      );
      expect(f.rpc.mock.calls.map(([name]) => name)).toEqual([
        "nwdcms_access_context",
        "nwdcms_managed_tenant",
        "nwdcms_prepare_account_creation",
        "nwdcms_complete_account_creation",
      ]);
      expect(response.headers.get("cache-control")).toContain("no-store");
    },
  );
  it("rejects cross-site writes before verification and privileged API calls", async () => {
    const f = fixture();
    expect(
      (
        await handleAdminRequest(
          request("accounts", input, "https://attacker.example"),
          f.dependencies,
        )
      ).status,
    ).toBe(403);
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.administrator).not.toHaveBeenCalled();
  });
  it("requires a verified Auth identity before reading account data", async () => {
    const f = fixture();
    f.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    expect((await handleAdminRequest(request(), f.dependencies)).status).toBe(401);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([{ password: "injected" }, { role: "dc" }, { district_id: otherDistrict }])(
    "rejects browser-supplied authority or passwords %j",
    async (extra) => {
      const f = fixture();
      expect(
        (await handleAdminRequest(request("accounts", { ...input, ...extra }), f.dependencies))
          .status,
      ).toBe(400);
      expect(f.administrator).not.toHaveBeenCalled();
    },
  );
  it("denies an unassigned office before calling Auth administration", async () => {
    const f = fixture({ ...officer, assignments: [] });
    expect((await handleAdminRequest(request(), f.dependencies)).status).toBe(403);
    expect(f.administrator).not.toHaveBeenCalled();
  });
  it("preserves existing accounts instead of replacing passwords", async () => {
    const f = fixture(principal, {
      ...school,
      account_id: accountId,
      username: input.username,
      account_active: true,
    });
    expect((await handleAdminRequest(request(), f.dependencies)).status).toBe(409);
    expect(f.createUser).not.toHaveBeenCalled();
    expect(f.updateUserById).not.toHaveBeenCalled();
  });
  it("does not reserve an account when the server admin configuration is missing", async () => {
    const f = fixture();
    f.administrator.mockImplementation(() => {
      throw new AdminFailure("provisioning_not_configured", 503, "Not configured");
    });
    expect((await handleAdminRequest(request(), f.dependencies)).status).toBe(503);
    expect(f.rpc.mock.calls.map(([name]) => name)).toEqual([
      "nwdcms_access_context",
      "nwdcms_managed_tenant",
    ]);
  });
  it("does not create an Auth user if the reservation is mismatched", async () => {
    const f = fixture();
    f.rpc.mockImplementation(
      async (name) =>
        ({
          error: null,
          data:
            name === "nwdcms_access_context"
              ? principal
              : name === "nwdcms_managed_tenant"
                ? school
                : {
                    reservation_id: reservationId,
                    tenant: school,
                    username: "someone-else",
                    display_name: "Other account",
                    state: "reserved",
                  },
        }) as never,
    );
    expect((await handleAdminRequest(request(), f.dependencies)).status).toBe(403);
    expect(f.createUser).not.toHaveBeenCalled();
  });
  it("keeps failed finalization private and never resets an existing user to recover", async () => {
    const f = fixture();
    const original = f.rpc.getMockImplementation()!;
    f.rpc.mockImplementation(async (name) =>
      name === "nwdcms_complete_account_creation"
        ? ({ data: null, error: { code: "XX000", message: "internal sensitive detail" } } as never)
        : original(name),
    );
    const response = await handleAdminRequest(request(), f.dependencies);
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(body).not.toContain("sensitive");
    expect(body).not.toContain("Nwd!7-");
    expect(f.updateUserById).not.toHaveBeenCalled();
  });
  it("rejects out-of-scope directory records even if an RPC returns them", async () => {
    const f = fixture({ ...officer, assignments: [] });
    expect(
      (
        await handleAdminRequest(
          new Request(`${config().origin}/api/admin/tenants?kind=school`),
          f.dependencies,
        )
      ).status,
    ).toBe(403);
  });
  it("requires institutions.manage to create an office", async () => {
    const f = fixture({
      ...principal,
      memberships: [{ ...principal.memberships[0]!, permissions: ["accounts.manage"] }],
    });
    expect(
      (
        await handleAdminRequest(
          request("offices", {
            district_id: district,
            name: "Office",
            section: "Female",
            sub_division: null,
            management: "manage",
            reason: input.reason,
            request_id: requestId,
          }),
          f.dependencies,
        )
      ).status,
    ).toBe(403);
    expect(f.rpc.mock.calls.map(([name]) => name)).toEqual(["nwdcms_access_context"]);
  });
  it("audits password reset before updating Auth and returns only a new unique password", async () => {
    const f = fixture(principal, {
      ...school,
      account_id: accountId,
      username: input.username,
      account_active: true,
    });
    const response = await handleAdminRequest(
      request("password-reset", {
        tenant_id: schoolId,
        reason: input.reason,
        request_id: requestId,
      }),
      f.dependencies,
    );
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(f.updateUserById).toHaveBeenCalledWith(accountId, {
      password: result.temporary_password,
      app_metadata: { nwdcms_password_reset: reservationId },
    });
    expect(f.createUser).not.toHaveBeenCalled();
  });
  it("does not allow POST to the read-only directory", async () => {
    const f = fixture();
    expect((await handleAdminRequest(request("tenants"), f.dependencies)).status).toBe(405);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("restricts register imports to district managers and verifies every batch result", async () => {
    const record = {
      source_key: "school:male:1",
      external_id: "SCH-12345",
      kind: "school",
      name: "Source school",
      code: "12345",
      username: "sch-12345",
      section: "Male",
      sub_division: null,
      tehsil: null,
      location: null,
      operational: true,
      source_file: "Reviewed workbook.xlsx",
      source_serial: 1,
      source_record: { emis: "12345" },
    };
    const batch = { district_id: district, import_id: "a".repeat(64), records: [record] };
    const f = fixture();
    const original = f.rpc.getMockImplementation()!;
    f.rpc.mockImplementation(async (name) =>
      name === "nwdcms_import_institutions"
        ? ({ data: { inserted: 1, unchanged: 0 }, error: null } as never)
        : original(name),
    );
    expect((await handleAdminRequest(request("import", batch), f.dependencies)).status).toBe(200);
    const denied = fixture(officer);
    expect((await handleAdminRequest(request("import", batch), denied.dependencies)).status).toBe(
      403,
    );
    expect(denied.rpc.mock.calls.map(([name]) => name)).toEqual(["nwdcms_access_context"]);
    const incomplete = fixture();
    const base = incomplete.rpc.getMockImplementation()!;
    incomplete.rpc.mockImplementation(async (name) =>
      name === "nwdcms_import_institutions"
        ? ({ data: { inserted: 0, unchanged: 0 }, error: null } as never)
        : base(name),
    );
    expect(
      (await handleAdminRequest(request("import", batch), incomplete.dependencies)).status,
    ).toBe(503);
  });
});
