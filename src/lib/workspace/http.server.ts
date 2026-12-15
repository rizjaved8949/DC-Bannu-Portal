import { z } from "zod";
import { readAuthConfig, type AuthConfig } from "@/lib/auth/config.server";
import { createRequestSupabase, type RequestSupabase } from "@/lib/auth/supabase.server";
import { requirePrincipal } from "@/lib/auth/session.server";
import { AuthFailure } from "@/lib/auth/contracts";
import { canAccessInstitution } from "@/lib/auth/authorization";
import {
  registerFiltersSchema,
  registerPageSchema,
  staffFiltersSchema,
  staffRegisterSchema,
} from "./register";
import { assertSameOrigin, privateResponse, readJsonBody } from "@/lib/auth/http-utils.server";
import {
  genderSchema,
  institutionSchema,
  staffSchema,
  reportSchema,
  pageSchema,
  summarySchema,
  reviewReportSchema,
} from "./contracts";
import {
  complaintSchema,
  complaintState,
  createComplaintSchema,
  updateComplaintSchema,
  complaintHistorySchema,
} from "./complaints";
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
interface Dependencies {
  config?: () => AuthConfig;
  client?: (request: Request, config: AuthConfig) => RequestSupabase;
}
export async function handleWorkspaceRequest(request: Request, dependencies: Dependencies = {}) {
  let scope: RequestSupabase | undefined;
  try {
    const url = new URL(request.url);
    const path = url.pathname;
    const read = [
      "/api/workspace/summary",
      "/api/workspace/register",
      "/api/workspace/staff-register",
      "/api/workspace/institutions",
      "/api/workspace/institution",
      "/api/workspace/staff",
      "/api/workspace/reports",
      "/api/workspace/complaints",
      "/api/workspace/complaint-history",
    ].includes(path);
    const write = [
      "/api/workspace/submit",
      "/api/workspace/review",
      "/api/workspace/complaint",
      "/api/workspace/complaint-update",
    ].includes(path);
    if (!read && !write) return privateResponse(json({ error: "not_found" }, 404));
    if (request.method !== (read ? "GET" : "POST"))
      return privateResponse(
        new Response(null, { status: 405, headers: { allow: read ? "GET" : "POST" } }),
      );
    const config = (dependencies.config ?? readAuthConfig)();
    if (write) assertSameOrigin(request, config);
    scope = (dependencies.client ?? createRequestSupabase)(request, config);
    const principal = await requirePrincipal(scope);
    if (path === "/api/workspace/submit")
      return privateResponse(
        json(
          {
            message:
              "Use named daily attendance to send new records. Earlier reports remain available.",
          },
          410,
        ),
        scope.headers,
      );
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(url.searchParams.get("page") ?? 1);
    const search = z
      .string()
      .trim()
      .max(100)
      .parse(url.searchParams.get("search") ?? "");
    let name: string;
    let args: Record<string, unknown> = {};
    let result: z.ZodType;
    if (path.endsWith("/register") || path.endsWith("/staff-register")) {
      const staff = path.endsWith("/staff-register");
      const filters = Object.fromEntries(
        [...url.searchParams].filter(([key]) => !["page", "size"].includes(key)),
      );
      name = staff ? "nwdcms_staff_view" : "nwdcms_register_view";
      args = {
        p_filters: (staff ? staffFiltersSchema : registerFiltersSchema).parse(filters),
        p_page: page,
        p_size: z.coerce
          .number()
          .refine((n) => [10, 20, 50].includes(n))
          .parse(url.searchParams.get("size") ?? 20),
      };
      result = staff ? staffRegisterSchema : registerPageSchema;
    } else if (path.endsWith("/summary")) {
      name = "nwdcms_workspace_summary";
      result = summarySchema;
    } else if (path.endsWith("/institutions")) {
      name = "nwdcms_read_institutions";
      args = {
        p_kind: z.enum(["school", "hospital", "office"]).parse(url.searchParams.get("kind")),
        p_search: search,
        p_page: page,
        p_section: genderSchema.nullable().parse(url.searchParams.get("section")),
      };
      result = pageSchema(institutionSchema);
    } else if (path.endsWith("/institution")) {
      name = "nwdcms_read_institution";
      args = { p_id: z.uuid().parse(url.searchParams.get("id")) };
      result = institutionSchema;
    } else if (path.endsWith("/staff")) {
      name = "nwdcms_read_staff";
      args = { p_search: search, p_page: page };
      result = pageSchema(staffSchema);
    } else if (path.endsWith("/reports")) {
      name = "nwdcms_read_reports";
      args = {
        p_page: page,
        p_search: search,
        p_status: z
          .enum(["received", "verified", "rejected"])
          .nullable()
          .parse(url.searchParams.get("status")),
      };
      result = pageSchema(reportSchema);
    } else if (path.endsWith("/complaints")) {
      name = "nwdcms_read_complaints";
      args = {
        p_page: page,
        p_search: search,
        p_state: complaintState.nullable().parse(url.searchParams.get("state")),
      };
      result = pageSchema(complaintSchema);
    } else if (path.endsWith("/complaint-history")) {
      name = "nwdcms_complaint_history";
      args = { p_id: z.uuid().parse(url.searchParams.get("id")), p_page: page };
      result = complaintHistorySchema;
    } else if (path.endsWith("/complaint") || path.endsWith("/complaint-update")) {
      const create = path.endsWith("/complaint");
      name = create ? "nwdcms_create_complaint" : "nwdcms_update_complaint";
      args = {
        p_input: (create ? createComplaintSchema : updateComplaintSchema).parse(
          await readJsonBody(request, 32768),
        ),
      };
      result = complaintSchema;
    } else {
      const raw = await readJsonBody(request);
      const input = reviewReportSchema.parse(raw);
      name = "nwdcms_review_report";
      args = { p_input: input };
      result = reportSchema;
    }
    const response = await scope.client.rpc(name, args);
    if (response.error) {
      const code = response.error.code;
      const status =
        code === "42501"
          ? 403
          : code === "23505" || code === "P1003"
            ? 409
            : ["22023", "23514", "23502", "22P02"].includes(code)
              ? 400
              : 503;
      return privateResponse(
        json(
          {
            error: status === 403 ? "forbidden" : "unavailable",
            message:
              status === 403
                ? "This record is outside your assigned workspace."
                : status === 400
                  ? "Please check the report details and totals."
                  : status === 409
                    ? "This request has already been used. Refresh and try again."
                    : "The workspace could not load. Please retry.",
          },
          status,
        ),
        scope.headers,
      );
    }
    const validated = result.safeParse(response.data);
    if (!validated.success)
      return privateResponse(
        json(
          {
            error: "unavailable",
            message: "The workspace response could not be verified. Please retry.",
          },
          503,
        ),
        scope.headers,
      );
    if (name !== "nwdcms_workspace_summary") {
      const value = validated.data as Record<string, unknown>;
      const records = (
        name === "nwdcms_complaint_history"
          ? [value]
          : Array.isArray(value["rows"])
            ? value["rows"]
            : [value]
      ) as Record<string, unknown>[];
      for (const row of records) {
        const district = String(row["district_id"]);
        const staff = name === "nwdcms_read_staff" || name === "nwdcms_staff_view";
        const report = name.includes("report");
        const complaint = name.includes("complaint");
        const id = String(
          staff
            ? (row["institution_id"] ?? district)
            : report || complaint
              ? row["institution_id"]
              : row["id"],
        );
        const permission =
          complaint && write
            ? // Institutions file a report; offices and the district answer it.
              name === "nwdcms_create_complaint"
              ? "messages.submit"
              : "messages.manage"
            : staff
              ? "personnel.read"
              : name === "nwdcms_review_report"
                ? "attendance.approve"
                : report
                  ? "attendance.read"
                  : "institutions.read";
        const ownOffice =
          row["kind"] === "office" &&
          principal.memberships.some(
            (m) =>
              m.tenant_kind === "office" &&
              m.tenant_id === id &&
              m.district_id === district &&
              m.permissions.includes("institutions.read"),
          );
        if (
          !ownOffice &&
          !canAccessInstitution(principal, { id, district_id: district }, permission)
        )
          throw new AuthFailure("no_access", 403);
      }
    }
    return privateResponse(json(validated.data, write ? 201 : 200), scope.headers);
  } catch (error) {
    if (error instanceof AuthFailure)
      return privateResponse(
        json({ error: error.code, message: error.message }, error.status),
        scope?.headers,
      );
    if (error instanceof z.ZodError)
      return privateResponse(
        json({ error: "invalid_request", message: "Please check the form and filters." }, 400),
        scope?.headers,
      );
    return privateResponse(
      json(
        {
          error: "unavailable",
          message: "The workspace is temporarily unavailable. Please retry.",
        },
        503,
      ),
      scope?.headers,
    );
  }
}
