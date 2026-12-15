import { z } from "zod";
import { readAuthConfig, type AuthConfig } from "@/lib/auth/config.server";
import { createRequestSupabase, type RequestSupabase } from "@/lib/auth/supabase.server";
import { AuthFailure, type AccessContext } from "@/lib/auth/contracts";
import { requirePrincipal } from "@/lib/auth/session.server";
import { usernameAuthIdentifier } from "@/lib/auth/username";
import { assertSameOrigin, privateResponse, readJsonBody } from "@/lib/auth/http-utils.server";
import {
  accountReservationSchema,
  accountResultSchema,
  accountStatusSchema,
  assignmentInputSchema,
  createAccountSchema,
  directorySchema,
  importBatchSchema,
  importResultSchema,
  officeInputSchema,
  resetPasswordSchema,
  tenantSchema,
  type ManagedTenant,
} from "./contracts";
import {
  canManageTenantAccounts,
  canOpenAccountManagement,
  canManageDistrictResource,
} from "./permissions";
import {
  AdminFailure,
  createAuthAdministrator,
  newAccountPassword,
  type AuthAdministrator,
} from "./provisioning.server";

interface Dependencies {
  config?: () => AuthConfig;
  client?: (request: Request, config: AuthConfig) => RequestSupabase;
  administrator?: (config: AuthConfig) => AuthAdministrator;
}
function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}
function deny(): never {
  throw new AdminFailure(
    "forbidden",
    403,
    "You do not have permission to manage this account or institution.",
  );
}
async function rpc(scope: RequestSupabase, name: string, args: Record<string, unknown>) {
  const result = await scope.client.rpc(name, args);
  if (result.error) {
    const code = result.error.code;
    if (code === "42501") deny();
    if (code === "23505")
      throw new AdminFailure(
        "duplicate",
        409,
        "This username or account already exists. Choose another username or reset the existing account.",
      );
    throw new AdminFailure(
      "setup_unavailable",
      503,
      "Account management is not available yet. Please contact the district administrator.",
    );
  }
  return result.data as unknown;
}
async function managedTenant(
  scope: RequestSupabase,
  principal: AccessContext,
  id: string,
): Promise<ManagedTenant> {
  const tenant = tenantSchema.parse(await rpc(scope, "nwdcms_managed_tenant", { p_tenant_id: id }));
  if (tenant.id !== id || !canManageTenantAccounts(principal, tenant)) deny();
  return tenant;
}

export async function handleAdminRequest(
  request: Request,
  dependencies: Dependencies = {},
): Promise<Response> {
  let scope: RequestSupabase | undefined;
  try {
    const url = new URL(request.url);
    const path = url.pathname;
    if (
      ![
        "/api/admin/tenants",
        "/api/admin/offices",
        "/api/admin/accounts",
        "/api/admin/assignments",
        "/api/admin/password-reset",
        "/api/admin/account-status",
        "/api/admin/import",
      ].includes(path)
    )
      return privateResponse(response({ error: "not_found" }, 404));
    const read =
      request.method === "GET" && (path === "/api/admin/tenants" || path === "/api/admin/offices");
    if (
      (!read && request.method !== "POST") ||
      (path === "/api/admin/tenants" && request.method !== "GET")
    )
      return privateResponse(
        new Response(null, {
          status: 405,
          headers: {
            allow: path.endsWith("tenants")
              ? "GET"
              : path.endsWith("offices")
                ? "GET, POST"
                : "POST",
          },
        }),
      );
    const config = (dependencies.config ?? readAuthConfig)();
    if (!read) assertSameOrigin(request, config);
    scope = (dependencies.client ?? createRequestSupabase)(request, config);
    const principal = await requirePrincipal(scope);
    if (!canOpenAccountManagement(principal)) deny();
    if (read) {
      const kind = path.endsWith("offices")
        ? "office"
        : z.enum(["office", "school", "hospital"]).parse(url.searchParams.get("kind") ?? "school");
      const search = z
        .string()
        .trim()
        .max(100)
        .parse(url.searchParams.get("search") ?? "");
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(10000)
        .parse(url.searchParams.get("page") ?? "1");
      const data = directorySchema.parse(
        await rpc(scope, "nwdcms_list_managed_tenants", {
          p_kind: kind,
          p_search: search,
          p_page: page,
          p_page_size: 20,
        }),
      );
      if (
        data.page !== page ||
        data.rows.some(
          (tenant) => tenant.kind !== kind || !canManageTenantAccounts(principal, tenant),
        )
      )
        deny();
      return privateResponse(response(data), scope.headers);
    }
    const raw = await readJsonBody(request, path.endsWith("import") ? 512000 : 16384);
    if (path === "/api/admin/offices") {
      const input = officeInputSchema.parse(raw);
      if (!canManageDistrictResource(principal, input.district_id, "institutions.manage")) deny();
      const office = tenantSchema.parse(
        await rpc(scope, "nwdcms_create_office", { p_input: input }),
      );
      if (office.kind !== "office" || office.district_id !== input.district_id) deny();
      return privateResponse(response({ office }, 201), scope.headers);
    }
    if (path === "/api/admin/assignments") {
      const input = assignmentInputSchema.parse(raw);
      const institution = await managedTenant(scope, principal, input.institution_id);
      const office = await managedTenant(scope, principal, input.office_id);
      if (
        !canManageDistrictResource(principal, institution.district_id, "assignments.manage") ||
        office.kind !== "office" ||
        !["school", "hospital"].includes(institution.kind) ||
        office.district_id !== institution.district_id
      )
        deny();
      await rpc(scope, "nwdcms_assign_institution", { p_input: input });
      return privateResponse(response({ saved: true }), scope.headers);
    }
    if (path === "/api/admin/import") {
      const input = importBatchSchema.parse(raw);
      if (!canManageDistrictResource(principal, input.district_id, "institutions.manage")) deny();
      const result = importResultSchema.parse(
        await rpc(scope, "nwdcms_import_institutions", { p_input: input }),
      );
      if (result.inserted + result.unchanged !== input.records.length)
        throw new AdminFailure(
          "import_incomplete",
          503,
          "The import did not confirm every record. Retry the same file; existing records will be preserved.",
        );
      return privateResponse(response(result), scope.headers);
    }
    if (path === "/api/admin/account-status") {
      const input = accountStatusSchema.parse(raw);
      const tenant = await managedTenant(scope, principal, input.tenant_id);
      if (!tenant.account_id || !tenant.username)
        throw new AdminFailure("no_account", 409, "Create an account for this institution first.");
      const account = accountResultSchema.parse(
        await rpc(scope, "nwdcms_set_account_active", { p_input: input }),
      );
      if (
        account.tenant_id !== tenant.id ||
        account.account_id !== tenant.account_id ||
        account.username !== tenant.username ||
        account.active !== input.active
      )
        deny();
      return privateResponse(response({ account }), scope.headers);
    }
    if (path === "/api/admin/password-reset") {
      const input = resetPasswordSchema.parse(raw);
      const tenant = await managedTenant(scope, principal, input.tenant_id);
      if (!tenant.account_id || !tenant.username)
        throw new AdminFailure("no_account", 409, "Create an account for this institution first.");
      const admin = (dependencies.administrator ?? createAuthAdministrator)(config);
      // The audited reservation is mandatory BEFORE touching Auth.
      const reservation = accountReservationSchema.parse(
        await rpc(scope, "nwdcms_prepare_password_reset", { p_input: input }),
      );
      if (
        reservation.tenant.id !== tenant.id ||
        reservation.tenant.kind !== tenant.kind ||
        reservation.tenant.district_id !== tenant.district_id ||
        reservation.tenant.account_id !== tenant.account_id ||
        reservation.username !== tenant.username ||
        reservation.state !== "reserved" ||
        !canManageTenantAccounts(principal, reservation.tenant)
      )
        deny();
      const password = newAccountPassword(tenant.kind, tenant.section);
      const updated = await admin.updateUserById(tenant.account_id, {
        password,
        app_metadata: { nwdcms_password_reset: reservation.reservation_id },
      });
      if (updated.error || updated.data.user?.id !== tenant.account_id)
        throw new AdminFailure(
          "reset_failed",
          503,
          "The password could not be reset. Please try again.",
        );
      const account = accountResultSchema.parse(
        await rpc(scope, "nwdcms_complete_password_reset", {
          p_reservation_id: reservation.reservation_id,
        }),
      );
      if (
        account.account_id !== tenant.account_id ||
        account.tenant_id !== tenant.id ||
        account.username !== tenant.username
      )
        deny();
      return privateResponse(response({ account, temporary_password: password }), scope.headers);
    }
    const input = createAccountSchema.parse(raw);
    const tenant = await managedTenant(scope, principal, input.tenant_id);
    if (tenant.account_id)
      throw new AdminFailure(
        "duplicate",
        409,
        "An account already exists. Use Reset password if access is needed.",
      );
    const admin = (dependencies.administrator ?? createAuthAdministrator)(config);
    // No role, scope or district is accepted from the browser; the database chooses these.
    const reservation = accountReservationSchema.parse(
      await rpc(scope, "nwdcms_prepare_account_creation", { p_input: input }),
    );
    if (
      reservation.tenant.id !== tenant.id ||
      reservation.tenant.kind !== tenant.kind ||
      reservation.tenant.district_id !== tenant.district_id ||
      reservation.username !== input.username ||
      !canManageTenantAccounts(principal, reservation.tenant)
    )
      deny();
    if (reservation.state !== "reserved")
      throw new AdminFailure(
        "duplicate",
        409,
        "This request was already completed. Refresh the account list.",
      );
    const password = newAccountPassword(tenant.kind, tenant.section);
    const created = await admin.createUser({
      email: usernameAuthIdentifier(input.username),
      password,
      email_confirm: true,
      user_metadata: { display_name: input.display_name },
      app_metadata: { nwdcms_reservation: reservation.reservation_id },
    });
    if (created.error || !created.data.user)
      throw new AdminFailure(
        "creation_failed",
        409,
        "The Auth account could not be created. The username may already exist; review the account list before retrying.",
      );
    // If finalization fails, the unassigned Auth user cannot enter the application.
    // Never delete/reset an existing user automatically to recover a failed operation.
    const account = accountResultSchema.parse(
      await rpc(scope, "nwdcms_complete_account_creation", {
        p_reservation_id: reservation.reservation_id,
        p_auth_user_id: created.data.user.id,
      }),
    );
    if (
      account.tenant_id !== tenant.id ||
      account.account_id !== created.data.user.id ||
      account.username !== input.username
    )
      deny();
    return privateResponse(response({ account, temporary_password: password }, 201), scope.headers);
  } catch (error) {
    if (error instanceof z.ZodError)
      return privateResponse(
        response(
          { error: "invalid_request", message: "Please check the form details and try again." },
          400,
        ),
        scope?.headers,
      );
    if (error instanceof AuthFailure || error instanceof AdminFailure)
      return privateResponse(
        response({ error: error.code, message: error.message }, error.status),
        scope?.headers,
      );
    return privateResponse(
      response(
        {
          error: "unavailable",
          message: "Account management is temporarily unavailable. Please try again.",
        },
        503,
      ),
      scope?.headers,
    );
  }
}
