import { z } from "zod";
import { pageSchema } from "./contracts";
export const complaintState = z.enum(["open", "in_progress", "resolved"]);
export const complaintLabels = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
} as const;
export const complaintCategories = [
  "Staff attendance",
  "Facilities",
  "Public service",
  "Conduct",
  "Other",
] as const;
export const complaintSchema = z
  .object({
    id: z.uuid(),
    institution_id: z.uuid(),
    district_id: z.uuid(),
    institution_name: z.string(),
    kind: z.enum(["school", "hospital"]),
    title: z.string(),
    description: z.string(),
    category: z.enum(complaintCategories),
    priority: z.enum(["Normal", "High", "Urgent"]),
    state: complaintState,
    owner: z.string().nullable(),
    resolution: z.string(),
    version: z.number().int().positive(),
    created_at: z.string(),
    updated_at: z.string(),
    can_manage: z.boolean(),
  })
  .strict();
export type Complaint = z.infer<typeof complaintSchema>;
const operation = { request_id: z.uuid(), reason: z.string().trim().min(8).max(500) };
export const createComplaintSchema = z
  .object({
    ...operation,
    institution_id: z.uuid(),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(10).max(4000),
    category: z.enum(complaintCategories),
    priority: z.enum(["Normal", "High", "Urgent"]),
    owner: z.string().trim().min(1).max(200).nullable(),
  })
  .strict();
export const updateComplaintSchema = z
  .object({
    ...operation,
    complaint_id: z.uuid(),
    expected_version: z.number().int().positive(),
    state: complaintState,
    owner: z.string().trim().min(1).max(200).nullable(),
    resolution: z.string().trim().max(2000),
  })
  .strict()
  .refine((v) => v.state !== "resolved" || v.resolution.length >= 10, {
    message: "Explain how the complaint was resolved.",
  });
export const complaintHistorySchema = pageSchema(
  z
    .object({
      version: z.number().int().positive(),
      before_state: complaintState.nullable(),
      after_state: complaintState,
      owner: z.string().nullable(),
      resolution: z.string(),
      reason: z.string(),
      actor_name: z.string(),
      recorded_at: z.string(),
    })
    .strict(),
)
  .extend({ institution_id: z.uuid(), district_id: z.uuid() })
  .strict();
