import type { AccessContext, Permission } from "./contracts";

export interface InstitutionResource {
  id: string;
  district_id: string;
}

/** Defense in depth; database RLS must independently enforce the same rules.
 * Resource identity must come from the database, not request-supplied district fields.
 * Office access requires BOTH an explicit assignment and a membership capability.
 * Institution gender/classification deliberately does not grant access.
 */
export function canAccessInstitution(
  principal: AccessContext,
  institution: InstitutionResource,
  permission: Permission,
): boolean {
  if (!principal.enabled) return false;
  return principal.memberships.some((membership) => {
    if (
      membership.district_id !== institution.district_id ||
      !membership.permissions.includes(permission)
    )
      return false;
    if (membership.tenant_kind === "district") {
      return membership.tenant_id === institution.district_id;
    }
    if (membership.tenant_kind === "school" || membership.tenant_kind === "hospital") {
      return membership.tenant_id === institution.id;
    }
    return principal.assignments.some(
      (assignment) =>
        assignment.office_id === membership.tenant_id &&
        assignment.institution_id === institution.id &&
        assignment.district_id === institution.district_id &&
        assignment.permissions.includes(permission),
    );
  });
}
