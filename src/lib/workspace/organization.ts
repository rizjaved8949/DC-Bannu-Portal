import { z } from "zod";
import { pageSchema } from "./contracts";

/** Terms of service a staff member can hold. Matches the database check. */
export const employmentTypes = [
  "Regular",
  "Contract",
  "Adhoc",
  "Daily wages",
  "Programme",
] as const;
export const dutyShifts = ["Morning", "Evening", "Night", "Rotating"] as const;
export const councils = ["PMDC", "PNMC", "Pharmacy Council of Pakistan", "Other"] as const;
/** Staff groups, as the attendance category of each designation's group. */
export const staffGroups = [
  "teacher",
  "school_support",
  "doctor",
  "nurse",
  "paramedic",
  "administration",
  "support",
  "health_staff",
] as const;
export type StaffGroup = (typeof staffGroups)[number];
/** Clinical staff must hold this council registration (nwdcms_private.required_council). */
export const requiredCouncil = (group: string | null | undefined) =>
  group === "doctor" ? "PMDC" : group === "nurse" ? "PNMC" : null;
export const personnelNumberPattern = /^[A-Za-z0-9/-]{2,40}$/;

/** Pakistani identity numbers, as printed: 12345-1234567-1.
 * The database additionally rejects thirteen repeated digits. */
export const identityPattern = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
export const isRepeatedDigits = (value: string) => /^([0-9])\1{12}$/.test(value.replace(/-/g, ""));
export const isValidIdentity = (value: string) =>
  identityPattern.test(value) && !isRepeatedDigits(value);

/** Formats digits as an identity number while the user types. */
export function formatIdentity(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

const identity = z
  .string()
  .trim()
  .regex(identityPattern)
  .refine((v) => !isRepeatedDigits(v), { message: "Enter a real identity number." });

export const designationDefaultSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["school", "hospital"]),
    name: z.string(),
    category_name: z.string(),
    attendance_category: z.string(),
  })
  .strict();
export const designationDefaultsSchema = z
  .object({ rows: z.array(designationDefaultSchema) })
  .strict();
export type DesignationDefault = z.infer<typeof designationDefaultSchema>;

export const organizationCategorySchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    name: z.string(),
    attendance_category: z.string(),
    active: z.boolean(),
  })
  .strict();

export const organizationDesignationSchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    category_id: z.uuid(),
    name: z.string(),
    active: z.boolean(),
    category_name: z.string(),
    category_active: z.boolean(),
    attendance_category: z.string(),
    in_use: z.number().int().nonnegative(),
  })
  .strict();
export type OrganizationDesignation = z.infer<typeof organizationDesignationSchema>;

export const organizationConfigurationSchema = z
  .object({
    institution_id: z.uuid(),
    district_id: z.uuid(),
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    can_manage: z.boolean(),
    categories: z.array(organizationCategorySchema),
    designations: z.array(organizationDesignationSchema),
  })
  .strict();
export type OrganizationConfiguration = z.infer<typeof organizationConfigurationSchema>;

const operation = { request_id: z.uuid(), reason: z.string().trim().min(8).max(500) };
const name = z.string().trim().min(2).max(120);

/** One endpoint, four actions, matching nwdcms_org_configure. */
export const configureSchema = z.discriminatedUnion("action", [
  z
    .object({ ...operation, institution_id: z.uuid(), action: z.literal("category.add"), name })
    .strict(),
  z
    .object({
      ...operation,
      institution_id: z.uuid(),
      action: z.literal("category.status"),
      id: z.uuid(),
      active: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...operation,
      institution_id: z.uuid(),
      action: z.literal("designation.add"),
      category_id: z.uuid(),
      name,
    })
    .strict(),
  z
    .object({
      ...operation,
      institution_id: z.uuid(),
      action: z.literal("designation.status"),
      id: z.uuid(),
      active: z.boolean(),
    })
    .strict(),
]);

export const employeeSchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    name: z.string(),
    origin: z.enum(["uploaded", "registered"]),
    inactive_from: z.iso.date().nullable(),
    father_name: z.string().nullable(),
    cnic: z.string().nullable(),
    b_form: z.string().nullable(),
    dob: z.iso.date().nullable(),
    gender: z.enum(["Male", "Female"]).nullable(),
    address: z.string().nullable(),
    district: z.string().nullable(),
    tehsil: z.string().nullable(),
    designation_id: z.uuid().nullable(),
    designation: z.string().nullable(),
    category: z.string().nullable(),
    mobile: z.string().nullable(),
    additional_contact: z.string().nullable(),
    photo_reference: z.string().nullable(),
    version: z.number().int().nonnegative(),
    /** False for a name carried over from the uploaded register. */
    complete: z.boolean(),
    attendance_category: z.enum(staffGroups),
    employment_type: z.enum(employmentTypes).nullable(),
    bps: z.number().int().min(1).max(22).nullable(),
    personnel_number: z.string().nullable(),
    appointment_date: z.iso.date().nullable(),
    posting_date: z.iso.date().nullable(),
    qualification: z.string().nullable(),
    specialization: z.string().nullable(),
    council: z.enum(councils).nullable(),
    council_number: z.string().nullable(),
    council_valid_until: z.iso.date().nullable(),
    duty_shift: z.enum(dutyShifts).nullable(),
    /** True once identity and every service detail the staff group needs are recorded. */
    service_complete: z.boolean(),
    updated_at: z.string().nullable(),
  })
  .strict();
export type Employee = z.infer<typeof employeeSchema>;
export const employeeListSchema = pageSchema(employeeSchema).extend({
  summary: z
    .object({
      total: z.number().int().nonnegative(),
      complete: z.number().int().nonnegative(),
      partial: z.number().int().nonnegative(),
      name_only: z.number().int().nonnegative(),
      groups: z.partialRecord(z.enum(staffGroups), z.number().int().nonnegative()),
    })
    .strict(),
});
export type EmployeeList = z.infer<typeof employeeListSchema>;

export const employeeSaveSchema = z
  .object({
    ...operation,
    institution_id: z.uuid(),
    person_id: z.uuid().nullable(),
    expected_version: z.number().int().nonnegative(),
    name: z.string().trim().min(2).max(200),
    father_name: z.string().trim().min(2).max(200),
    cnic: identity.nullable(),
    b_form: identity.nullable(),
    dob: z.iso.date(),
    gender: z.enum(["Male", "Female"]),
    address: z.string().trim().min(5).max(1000),
    district: z.string().trim().min(2).max(100),
    tehsil: z.string().trim().min(2).max(100),
    designation_id: z.uuid(),
    mobile: z.string().trim().min(7).max(24).nullable(),
    additional_contact: z.string().trim().max(500).nullable(),
    employment_type: z.enum(employmentTypes),
    bps: z.number().int().min(1).max(22).nullable(),
    personnel_number: z.string().trim().regex(personnelNumberPattern).nullable(),
    appointment_date: z.iso.date(),
    posting_date: z.iso.date(),
    qualification: z.string().trim().min(2).max(200),
    specialization: z.string().trim().min(2).max(200).nullable(),
    council: z.enum(councils).nullable(),
    council_number: z.string().trim().min(2).max(60).nullable(),
    council_valid_until: z.iso.date().nullable(),
    duty_shift: z.enum(dutyShifts).nullable(),
  })
  .strict()
  // An employee is identified by a CNIC or, where applicable, a B-Form.
  .refine((v) => Boolean(v.cnic) || Boolean(v.b_form), {
    message: "Enter a CNIC or a B-Form number.",
    path: ["cnic"],
  })
  .refine((v) => v.employment_type !== "Regular" || v.bps !== null, {
    message: "Choose the pay scale (BPS) for a regular post.",
    path: ["bps"],
  })
  .refine((v) => v.posting_date >= v.appointment_date, {
    message: "The posting date cannot be before the first appointment.",
    path: ["posting_date"],
  })
  .refine((v) => (v.council === null) === (v.council_number === null), {
    message: "Enter both the council and the registration number, or neither.",
    path: ["council_number"],
  });
