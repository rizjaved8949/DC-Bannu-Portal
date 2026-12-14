import { z } from "zod";
import { pageSchema } from "@/lib/workspace/contracts";
export const attendanceStatuses = [
  "present",
  "absent",
  "late",
  "leave",
  "half_day",
  "on_duty",
  "holiday",
] as const;
export const statusLabels: Record<(typeof attendanceStatuses)[number], string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  leave: "Leave",
  half_day: "Half day",
  on_duty: "On duty",
  holiday: "Holiday",
};
export const statusSchema = z.enum(attendanceStatuses);
export const dateSchema = z.iso.date();
const count = z.number().int().nonnegative();
const totals = {
  total: count,
  marked: count,
  present: count,
  absent: count,
  late: count,
  leave: count,
  half_day: count,
  on_duty: count,
  holiday: count,
};
const scope = { institution_id: z.uuid(), district_id: z.uuid() };
export const metaSchema = z.object({ today: dateSchema, start_date: dateSchema }).strict();
export const daySchema = z
  .object({
    id: z.uuid(),
    ...scope,
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    attendance_date: dateSchema,
    state: z.enum(["draft", "submitted"]),
    review_state: z.enum(["received", "verified", "rejected"]),
    revision: count,
    last_submitted_at: z.string().nullable(),
    updated_at: z.string(),
    ...totals,
    can_review: z.boolean(),
  })
  .strict();
export type AttendanceDay = z.infer<typeof daySchema>;
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable();
export const valueSchema = z
  .object({
    status: statusSchema,
    check_in: time,
    check_out: time,
    leaves_next_day: z.boolean(),
    remarks: z.string().max(500),
  })
  .strict();
export type AttendanceValue = z.infer<typeof valueSchema>;
export const personSchema = z
  .object({
    id: z.uuid(),
    ...scope,
    name: z.string(),
    person_type: z.enum(["staff", "student"]),
    category: z.string(),
    identifier: z.string().nullable(),
    class_group: z.string().nullable(),
    designation: z.string().nullable(),
    origin: z.enum(["uploaded", "registered"]),
    inactive_from: dateSchema.nullable(),
    mark_id: z.uuid().nullable(),
    version: count,
    status: statusSchema.nullable(),
    check_in: time,
    check_out: time,
    leaves_next_day: z.boolean(),
    remarks: z.string(),
    deleted: z.boolean(),
    saved_at: z.string().nullable(),
    pending_change: z.boolean(),
  })
  .strict();
export type AttendancePerson = z.infer<typeof personSchema>;
export const rosterSchema = pageSchema(personSchema)
  .extend({
    ...scope,
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    attendance_date: dateSchema,
    classes: z.array(z.string()),
    counts: z.object({ staff: count, students: count }).strict(),
    pending_changes: count,
    day: daySchema.nullable(),
    can_record: z.boolean(),
    can_manage_names: z.boolean(),
    can_correct: z.boolean(),
    can_remove: z.boolean(),
    can_restore: z.boolean(),
  })
  .strict();
export type AttendanceRoster = z.infer<typeof rosterSchema>;
export const summarySchema = z
  .object({
    attendance_date: dateSchema,
    institutions: count,
    ready_institutions: count,
    listed: count,
    staff: count,
    students: count,
    marked: count,
    present: count,
    absent: count,
    late: count,
    leave: count,
    half_day: count,
    on_duty: count,
    holiday: count,
    started: count,
    submitted: count,
    pending_review: count,
    pending_changes: count,
  })
  .strict();
export const changeSchema = z
  .object({
    id: z.uuid(),
    mark_id: z.uuid(),
    ...scope,
    institution_name: z.string(),
    person_name: z.string(),
    attendance_date: dateSchema,
    expected_version: count,
    before_value: valueSchema,
    proposed: valueSchema,
    reason: z.string(),
    state: z.enum(["pending", "approved", "rejected"]),
    requested_at: z.string(),
    requested_by_name: z.string(),
    decision_reason: z.string().nullable(),
    can_decide: z.boolean(),
  })
  .strict();
export const historySchema = pageSchema(
  z
    .object({
      version: count,
      action: z.string(),
      before_value: z.record(z.string(), z.unknown()).nullable(),
      after_value: z.record(z.string(), z.unknown()),
      reason: z.string(),
      actor_name: z.string(),
      recorded_at: z.string(),
    })
    .strict(),
)
  .extend({ ...scope, person_name: z.string() })
  .strict();
const operation = { request_id: z.uuid(), reason: z.string().trim().min(8).max(500) };
const base = { institution_id: z.uuid(), attendance_date: dateSchema };
export const saveSchema = z
  .object({
    ...base,
    ...operation,
    correction_confirmed: z.boolean(),
    rows: z
      .array(valueSchema.extend({ person_id: z.uuid(), expected_version: count }).strict())
      .min(1)
      .max(100),
  })
  .strict();
export const namesSchema = z
  .object({
    institution_id: z.uuid(),
    ...operation,
    category: z.enum([
      "student",
      "teacher",
      "school_support",
      "doctor",
      "nurse",
      "paramedic",
      "administration",
      "support",
      "health_staff",
    ]),
    class_group: z.string().trim().min(1).max(80).nullable(),
    designation: z.string().trim().min(1).max(200).nullable(),
    people: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            identifier: z.string().trim().min(1).max(80).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export const sendSchema = z
  .object({ ...base, ...operation, expected_updated_at: z.string().min(1).max(80) })
  .strict();
export const reviewSchema = z
  .object({
    ...operation,
    day_id: z.uuid(),
    decision: z.enum(["verified", "rejected"]),
    expected_updated_at: z.string().min(1).max(80),
  })
  .strict();
export const decisionSchema = z
  .object({ ...operation, change_id: z.uuid(), decision: z.enum(["approved", "rejected"]) })
  .strict();
export const archiveSchema = z.object({ ...operation, person_id: z.uuid() }).strict();
export const removeSchema = z
  .object({
    ...operation,
    mark_id: z.uuid(),
    expected_version: count,
    action: z.enum(["remove", "restore"]),
  })
  .strict();
