import { z } from "zod";
import { institutionSchema, staffSchema } from "./contracts";

export const registerFiltersSchema = z
  .object({
    kind: z.enum(["all", "school", "hospital"]).default("all"),
    search: z.string().trim().max(100).default(""),
    section: z.enum(["", "Male", "Female"]).default(""),
    sub_division: z.string().max(100).default(""),
    tehsil: z.string().max(100).default(""),
    category: z.string().max(100).default(""),
    status: z.enum(["", "Functional", "Non-functional", "Closed"]).default(""),
    sort: z.enum(["source", "name", "students", "teachers"]).default("source"),
  })
  .strict();
export type RegisterFilters = z.infer<typeof registerFiltersSchema>;
const count = z.number().int().nonnegative();
const group = z
  .object({
    dimension: z.enum(["sub_division", "tehsil", "category", "status", "section"]),
    name: z.string(),
    total: count,
  })
  .strict();
const post = z
  .object({
    name: z.string(),
    sanctioned: z.number().nullable(),
    filled: z.number().nullable(),
    vacancies: z.number().nullable(),
    known: count,
  })
  .strict();
export const registerSnapshotSchema = z
  .object({
    total: count,
    schools: count,
    hospitals: count,
    functional: count,
    nonfunctional: count,
    closed: count,
    students: z.number().nullable(),
    teachers: z.number().nullable(),
    student_records: count,
    teacher_records: count,
    coordinates: count,
    staff_source_rows: count,
    staff_profiles: count,
    repeated_staff_rows: count,
    groups: z.array(group),
    services: z.array(
      z.object({ name: z.string(), available: count, unavailable: count, unknown: count }).strict(),
    ),
    posts: z.array(post),
  })
  .strict();
export const registerPageSchema = z
  .object({
    rows: z.array(institutionSchema).max(50),
    total: count,
    page: count.positive(),
    page_size: z.union([z.literal(10), z.literal(20), z.literal(50)]),
    snapshot: registerSnapshotSchema,
    facets: z
      .object({
        sub_division: z.array(z.string()),
        tehsil: z.array(z.string()),
        category: z.array(z.string()),
      })
      .strict(),
  })
  .strict();
export type RegisterSnapshot = z.infer<typeof registerSnapshotSchema>;
export const staffFiltersSchema = z
  .object({
    search: z.string().trim().max(100).default(""),
    match: z.enum(["all", "linked", "unmatched"]).default("all"),
    institution: z.union([z.literal(""), z.uuid()]).default(""),
    sub_division: z.string().max(100).default(""),
    tehsil: z.string().max(100).default(""),
  })
  .strict();
export const groupedStaffSchema = staffSchema
  .extend({
    source_rows: z.array(z.object({ id: z.uuid(), serial: count.positive() }).strict()).min(1),
  })
  .strict();
export type GroupedStaffMember = z.infer<typeof groupedStaffSchema>;
export const staffRegisterSchema = z
  .object({
    rows: z.array(groupedStaffSchema).max(50),
    total: count,
    source_total: count,
    repeated_rows: count,
    linked: count,
    unmatched: count,
    page: count.positive(),
    page_size: z.union([z.literal(10), z.literal(20), z.literal(50)]),
  })
  .strict();

export async function registerApi(path: string): Promise<unknown> {
  const response = await fetch(`/api/workspace/${path}`, { credentials: "same-origin" });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.message ?? "Could not load the register. Please try again.");
  return data;
}

/** Export exactly the visible, authorized rows; neutralize spreadsheet formulas in source text. */
export function exportRegister(name: string, headers: string[], rows: unknown[][]) {
  const cell = (value: unknown) => {
    const raw = value === null || value === undefined ? "Not supplied" : String(value);
    const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".csv";
  link.click();
  URL.revokeObjectURL(url);
}
