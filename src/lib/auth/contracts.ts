import { z } from "zod";
import { usernameSchema } from "./username";

export const permissionSchema = z.enum([
  "institutions.read",
  "institutions.manage",
  "personnel.read",
  "personnel.manage",
  "attendance.read",
  "attendance.record",
  "attendance.correct",
  "attendance.approve",
  "attendance.delete",
  "attendance.restore",
  "reports.export",
  "accounts.manage",
  "assignments.manage",
  "designations.manage",
  "messages.submit",
  "messages.manage",
]);
export type Permission = z.infer<typeof permissionSchema>;

export const membershipSchema = z
  .object({
    tenant_id: z.uuid(),
    tenant_name: z.string().trim().min(1).max(200),
    tenant_kind: z.enum(["district", "office", "school", "hospital"]),
    district_id: z.uuid(),
    role_code: z.string().trim().min(1).max(80),
    permissions: z.array(permissionSchema).max(16),
  })
  .strict();

export const assignmentSchema = z
  .object({
    office_id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    permissions: z.array(permissionSchema).max(16),
  })
  .strict();

/** Only the authenticated database RPC may produce this contract. Never accept it from a form. */
export const accessContextSchema = z
  .object({
    schema_version: z.literal(1),
    user_id: z.uuid(),
    display_name: z.string().trim().min(1).max(200),
    enabled: z.literal(true),
    memberships: z.array(membershipSchema).min(1).max(100),
    assignments: z.array(assignmentSchema).max(10000),
  })
  .strict();
export type AccessContext = z.infer<typeof accessContextSchema>;

export const loginSchema = z
  .object({
    username: usernameSchema,
    // Passwords must not be trimmed or truncated; Supabase applies the configured policy.
    password: z.string().min(1).max(4096),
  })
  .strict();

export const authErrorCodeSchema = z.enum([
  "invalid_credentials",
  "invalid_request",
  "no_access",
  "unavailable",
  "not_configured",
  "rate_limited",
  "session_expired",
]);
export type AuthErrorCode = z.infer<typeof authErrorCodeSchema>;

export const AUTH_MESSAGES: Record<AuthErrorCode, string> = {
  invalid_credentials: "The username or password is incorrect. Please try again.",
  invalid_request: "Please enter a valid username and password.",
  no_access:
    "Your account does not have an active workspace assignment. Contact the district administrator.",
  unavailable: "Sign-in is temporarily unavailable. Please try again shortly.",
  not_configured: "Secure sign-in is awaiting setup by the district administrator.",
  rate_limited: "Too many sign-in attempts. Please wait before trying again.",
  session_expired: "Please sign in to continue.",
};

export class AuthFailure extends Error {
  constructor(
    public readonly code: AuthErrorCode,
    public readonly status: number,
  ) {
    super(AUTH_MESSAGES[code]);
    this.name = "AuthFailure";
  }
}

export const livePageStateSchema = z
  .object({
    configured: z.boolean(),
    principal: accessContextSchema.nullable(),
    error: authErrorCodeSchema.nullable(),
  })
  .strict();
export type LivePageState = z.infer<typeof livePageStateSchema>;
