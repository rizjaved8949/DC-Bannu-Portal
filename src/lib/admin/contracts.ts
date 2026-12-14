import { z } from "zod";
import { usernameSchema } from "@/lib/auth/username";

export const tenantKindSchema = z.enum(["district", "office", "school", "hospital"]);
export const tenantSchema = z
  .object({
    id: z.uuid(),
    district_id: z.uuid(),
    name: z.string().min(1).max(240),
    kind: tenantKindSchema,
    code: z.string().max(100).nullable(),
    section: z.enum(["Male", "Female", "Mixed", "Unspecified"]),
    sub_division: z.string().max(100).nullable(),
    tehsil: z.string().max(100).nullable(),
    office_id: z.uuid().nullable(),
    office_name: z.string().max(240).nullable(),
    account_id: z.uuid().nullable(),
    username: usernameSchema.nullable(),
    account_active: z.boolean().nullable(),
    suggested_username: usernameSchema,
  })
  .strict();
export type ManagedTenant = z.infer<typeof tenantSchema>;

export const directorySchema = z
  .object({
    rows: z.array(tenantSchema).max(20),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    page_size: z.literal(20),
  })
  .strict();
export type TenantDirectory = z.infer<typeof directorySchema>;

export const reasonSchema = z
  .string()
  .trim()
  .min(8, "Give a reason of at least 8 characters.")
  .max(500);
export const createAccountSchema = z
  .object({
    tenant_id: z.uuid(),
    username: usernameSchema,
    display_name: z.string().trim().min(2).max(200),
    reason: reasonSchema,
    request_id: z.uuid(),
  })
  .strict();
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const officeInputSchema = z
  .object({
    district_id: z.uuid(),
    name: z.string().trim().min(3).max(200),
    section: z.enum(["Male", "Female"]),
    sub_division: z.string().trim().min(2).max(100).nullable(),
    management: z.enum(["view", "manage"]),
    reason: reasonSchema,
    request_id: z.uuid(),
  })
  .strict();
export const assignmentInputSchema = z
  .object({
    institution_id: z.uuid(),
    office_id: z.uuid(),
    management: z.enum(["view", "manage"]),
    reason: reasonSchema,
    request_id: z.uuid(),
  })
  .strict();
export const resetPasswordSchema = z
  .object({ tenant_id: z.uuid(), reason: reasonSchema, request_id: z.uuid() })
  .strict();
export const accountStatusSchema = z
  .object({ tenant_id: z.uuid(), active: z.boolean(), reason: reasonSchema, request_id: z.uuid() })
  .strict();

export const accountReservationSchema = z
  .object({
    reservation_id: z.uuid(),
    tenant: tenantSchema,
    username: usernameSchema,
    display_name: z.string().min(2).max(200),
    state: z.enum(["reserved", "completed"]),
  })
  .strict();
export const accountResultSchema = z
  .object({
    account_id: z.uuid(),
    tenant_id: z.uuid(),
    username: usernameSchema,
    active: z.boolean(),
  })
  .strict();
export type AccountResult = z.infer<typeof accountResultSchema>;
export const oneTimeCredentialSchema = z
  .object({
    account: accountResultSchema,
    temporary_password: z.string().min(16).max(128).nullable(),
  })
  .strict();
export type OneTimeCredential = z.infer<typeof oneTimeCredentialSchema>;

export const importRowSchema = z
  .object({
    source_key: z.string().min(1).max(100),
    external_id: z.string().min(1).max(100),
    kind: z.enum(["school", "hospital"]),
    name: z.string().min(1).max(240),
    code: z.string().max(100).nullable(),
    username: usernameSchema,
    section: z.enum(["Male", "Female", "Unspecified"]),
    sub_division: z.string().max(100).nullable(),
    tehsil: z.string().max(100).nullable(),
    location: z.string().max(500).nullable(),
    operational: z.boolean(),
    source_file: z.string().min(1).max(240),
    source_serial: z.number().int().positive(),
    source_record: z.record(z.string(), z.unknown()),
  })
  .strict();
export type InstitutionImportRow = z.infer<typeof importRowSchema>;
export const importBatchSchema = z
  .object({
    district_id: z.uuid(),
    import_id: z.string().regex(/^[a-f0-9]{64}$/),
    records: z.array(importRowSchema).min(1).max(50),
  })
  .strict();
export const importResultSchema = z
  .object({ inserted: z.number().int().nonnegative(), unchanged: z.number().int().nonnegative() })
  .strict();

export const manifestSchema = z
  .object({
    version: z.literal(1),
    district: z.literal("North Waziristan"),
    source_hashes: z
      .object({ schools: z.string().length(64), health: z.string().length(64) })
      .strict(),
    rows: z.array(importRowSchema).length(1280),
    bootstrap_username: usernameSchema,
  })
  .strict();
