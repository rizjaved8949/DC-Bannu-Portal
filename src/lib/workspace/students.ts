import { z } from "zod";
import { pageSchema } from "./contracts";
import { identityPattern, isRepeatedDigits } from "./organization";

/** Grades a school class can hold, in teaching order. Matches the database check. */
export const grades = [
  "ECE",
  "Katchi",
  "Class 1",
  "Class 2",
  "Class 3",
  "Class 4",
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
] as const;
export const guardianRelations = [
  "Father",
  "Mother",
  "Brother",
  "Sister",
  "Uncle",
  "Grandfather",
  "Grandmother",
  "Other",
] as const;
export const leavingReasons = [
  "Transferred to another school",
  "Left school",
  "Completed school",
  "Other",
] as const;
export const admissionNumberPattern = /^[A-Za-z0-9/-]{1,30}$/;
export const sectionPattern = /^[A-Za-z0-9 ]{1,20}$/;

const identity = z
  .string()
  .trim()
  .regex(identityPattern)
  .refine((v) => !isRepeatedDigits(v), { message: "Enter a real identity number." });
const operation = { request_id: z.uuid(), reason: z.string().trim().min(8).max(500) };

export const schoolClassSchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    grade: z.enum(grades),
    section: z.string().nullable(),
    name: z.string(),
    class_teacher_id: z.uuid().nullable(),
    class_teacher: z.string().nullable(),
    capacity: z.number().int().nullable(),
    room: z.string().nullable(),
    active: z.boolean(),
    version: z.number().int().positive(),
    students: z.number().int().nonnegative(),
    boys: z.number().int().nonnegative(),
    girls: z.number().int().nonnegative(),
  })
  .strict();
export type SchoolClass = z.infer<typeof schoolClassSchema>;

export const schoolClassesSchema = z
  .object({
    institution_id: z.uuid(),
    district_id: z.uuid(),
    institution_name: z.string(),
    can_manage: z.boolean(),
    classes: z.array(schoolClassSchema),
    teachers: z.array(
      z.object({ id: z.uuid(), name: z.string(), designation: z.string().nullable() }).strict(),
    ),
    /** Names added on the attendance list that have no complete record yet. */
    unassigned: z.number().int().nonnegative(),
  })
  .strict();
export type SchoolClasses = z.infer<typeof schoolClassesSchema>;

export const classSaveSchema = z
  .object({
    ...operation,
    institution_id: z.uuid(),
    class_id: z.uuid().nullable(),
    expected_version: z.number().int().nonnegative(),
    grade: z.enum(grades),
    section: z.string().trim().regex(sectionPattern).nullable(),
    class_teacher_id: z.uuid().nullable(),
    capacity: z.number().int().min(1).max(150).nullable(),
    room: z.string().trim().min(1).max(40).nullable(),
    active: z.boolean(),
  })
  .strict();

export const studentSchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    institution_name: z.string(),
    name: z.string(),
    origin: z.enum(["uploaded", "registered"]),
    class_id: z.uuid().nullable(),
    class_name: z.string().nullable(),
    grade: z.enum(grades).nullable(),
    admission_number: z.string().nullable(),
    admission_date: z.iso.date().nullable(),
    father_name: z.string().nullable(),
    b_form: z.string().nullable(),
    dob: z.iso.date().nullable(),
    gender: z.enum(["Male", "Female"]).nullable(),
    guardian_name: z.string().nullable(),
    guardian_relation: z.enum(guardianRelations).nullable(),
    guardian_cnic: z.string().nullable(),
    guardian_mobile: z.string().nullable(),
    address: z.string().nullable(),
    previous_school: z.string().nullable(),
    leaving_date: z.iso.date().nullable(),
    leaving_reason: z.enum(leavingReasons).nullable(),
    status: z.enum(["current", "left"]),
    /** False for a name added on the attendance list without a full record. */
    complete: z.boolean(),
    version: z.number().int().nonnegative(),
    updated_at: z.string().nullable(),
  })
  .strict();
export type Student = z.infer<typeof studentSchema>;

export const studentListSchema = pageSchema(studentSchema).extend({
  summary: z
    .object({
      current: z.number().int().nonnegative(),
      boys: z.number().int().nonnegative(),
      girls: z.number().int().nonnegative(),
      left: z.number().int().nonnegative(),
      incomplete: z.number().int().nonnegative(),
    })
    .strict(),
});
export type StudentList = z.infer<typeof studentListSchema>;

export const studentSaveSchema = z
  .object({
    ...operation,
    institution_id: z.uuid(),
    person_id: z.uuid().nullable(),
    expected_version: z.number().int().nonnegative(),
    class_id: z.uuid(),
    name: z.string().trim().min(2).max(200),
    father_name: z.string().trim().min(2).max(200),
    b_form: identity.nullable(),
    dob: z.iso.date(),
    gender: z.enum(["Male", "Female"]),
    admission_number: z.string().trim().regex(admissionNumberPattern),
    admission_date: z.iso.date(),
    guardian_name: z.string().trim().min(2).max(200),
    guardian_relation: z.enum(guardianRelations),
    guardian_cnic: identity.nullable(),
    guardian_mobile: z.string().trim().min(7).max(24).nullable(),
    address: z.string().trim().min(5).max(1000),
    previous_school: z.string().trim().min(2).max(200).nullable(),
  })
  .strict()
  .refine((v) => v.admission_date > v.dob, {
    message: "The admission date must be after the date of birth.",
    path: ["admission_date"],
  });

export const studentStatusSchema = z.discriminatedUnion("action", [
  z
    .object({
      ...operation,
      person_id: z.uuid(),
      expected_version: z.number().int().positive(),
      action: z.literal("leave"),
      leaving_date: z.iso.date(),
      leaving_reason: z.enum(leavingReasons),
    })
    .strict(),
  z
    .object({
      ...operation,
      person_id: z.uuid(),
      expected_version: z.number().int().positive(),
      action: z.literal("readmit"),
    })
    .strict(),
]);
