import { z } from "zod";
export const viewSchema = z.enum([
  "overview",
  "attendance-dashboard",
  "records",
  "attendance",
  "names",
  "history",
  "changes",
  "schools",
  "health",
  "offices",
  "staff",
  "students",
  "reports",
  "submit",
  "accounts",
  "map",
  "inbox",
  "review",
  "complaints",
  "employees",
  "classes",
  "designations",
  "field-app",
]);
export type WorkspaceView = z.infer<typeof viewSchema>;
export const genderSchema = z.enum(["Male", "Female"]);
export const institutionSchema = z
  .object({
    id: z.uuid(),
    district_id: z.uuid(),
    name: z.string(),
    kind: z.enum(["school", "hospital", "office"]),
    code: z.string().nullable(),
    section: genderSchema.nullable(),
    sub_division: z.string().nullable(),
    tehsil: z.string().nullable(),
    location: z.string().nullable(),
    operational: z.boolean().nullable(),
    office_name: z.string().nullable(),
    account_active: z.boolean().nullable(),
    source_record: z.record(z.string(), z.unknown()).nullable(),
  })
  .strict();
export type Institution = z.infer<typeof institutionSchema>;
export const staffSchema = z
  .object({
    id: z.uuid(),
    district_id: z.uuid(),
    name: z.string(),
    designation: z.string().nullable(),
    contact: z.string().nullable(),
    source_record: z.record(z.string(), z.unknown()),
    institution_name: z.string().nullable(),
    institution_id: z.uuid().nullable(),
    sub_division: z.string().nullable(),
    tehsil: z.string().nullable(),
  })
  .strict();
export type StaffMember = z.infer<typeof staffSchema>;
export const reportSchema = z
  .object({
    id: z.uuid(),
    district_id: z.uuid(),
    institution_id: z.uuid(),
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    section: genderSchema.nullable(),
    report_date: z.string(),
    submitted_at: z.string(),
    staff_present: z.number(),
    staff_total: z.number(),
    students_present: z.number().nullable(),
    students_total: z.number().nullable(),
    patients_seen: z.number().nullable(),
    notes: z.string(),
    status: z.enum(["received", "verified", "rejected"]),
    can_review: z.boolean(),
  })
  .strict();
export type IncomingReport = z.infer<typeof reportSchema>;
export const pageSchema = <T extends z.ZodType>(row: T) =>
  z
    .object({
      rows: z.array(row).max(20),
      total: z.number().int().nonnegative(),
      page: z.number().int().positive(),
      page_size: z.literal(20),
    })
    .strict();
export const summarySchema = z
  .object({
    reporting_date: z.string(),
    schools: z.number(),
    hospitals: z.number(),
    operational: z.number(),
    male: z.number(),
    female: z.number(),
    students: z.number(),
    student_records: z.number(),
    teachers: z.number(),
    named_staff: z.number(),
    reports_today: z.number(),
    awaiting_report: z.number(),
    pending_review: z.number(),
    verified: z.number(),
    staff_present: z.number(),
    staff_total: z.number(),
    students_present: z.number(),
    patients_seen: z.number(),
    areas: z.array(
      z.object({ name: z.string(), total: z.number(), reported: z.number() }).strict(),
    ),
  })
  .strict();
const count = z.number().int().min(0).max(1000000);
export const submitReportSchema = z
  .object({
    institution_id: z.uuid(),
    request_id: z.uuid(),
    staff_present: count,
    staff_total: count,
    students_present: count.nullable(),
    students_total: count.nullable(),
    patients_seen: count.nullable(),
    notes: z.string().trim().max(1000),
  })
  .strict()
  .refine((r) => r.staff_present <= r.staff_total, {
    message: "Staff present cannot exceed total staff.",
  })
  .refine(
    (r) =>
      r.students_present === null ||
      (r.students_total !== null && r.students_present <= r.students_total),
    { message: "Students present cannot exceed total students." },
  );
export const reviewReportSchema = z
  .object({
    report_id: z.uuid(),
    request_id: z.uuid(),
    status: z.enum(["verified", "rejected"]),
    reason: z.string().trim().min(8).max(500),
  })
  .strict();
