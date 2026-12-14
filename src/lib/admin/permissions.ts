import type { AccessContext, Permission } from "@/lib/auth/contracts";
import { canAccessInstitution } from "@/lib/auth/authorization";
import type { ManagedTenant } from "./contracts";

export function isDistrictAccountManager(principal: AccessContext, districtId?: string): boolean {
  return (
    principal.enabled &&
    principal.memberships.some(
      (membership) =>
        membership.tenant_kind === "district" &&
        membership.tenant_id === membership.district_id &&
        (!districtId || membership.district_id === districtId) &&
        membership.permissions.includes("accounts.manage"),
    )
  );
}
export function canOpenAccountManagement(principal: AccessContext): boolean {
  return (
    principal.enabled &&
    principal.memberships.some(
      (membership) =>
        (membership.tenant_kind === "district" || membership.tenant_kind === "office") &&
        membership.permissions.includes("accounts.manage"),
    )
  );
}
export function canManageDistrictResource(
  principal: AccessContext,
  districtId: string,
  permission: Permission,
): boolean {
  return (
    principal.enabled &&
    principal.memberships.some(
      (m) =>
        m.tenant_kind === "district" &&
        m.tenant_id === districtId &&
        m.district_id === districtId &&
        m.permissions.includes("accounts.manage") &&
        m.permissions.includes(permission),
    )
  );
}
export function canManageTenantAccounts(principal: AccessContext, tenant: ManagedTenant): boolean {
  if (tenant.kind === "district") return false; // Initial DC is an out-of-band, audited bootstrap.
  if (tenant.kind === "office") return isDistrictAccountManager(principal, tenant.district_id);
  const managers = {
    ...principal,
    memberships: principal.memberships.filter(
      (membership) => membership.tenant_kind === "district" || membership.tenant_kind === "office",
    ),
  };
  return canAccessInstitution(
    managers,
    { id: tenant.id, district_id: tenant.district_id },
    "accounts.manage",
  );
}
