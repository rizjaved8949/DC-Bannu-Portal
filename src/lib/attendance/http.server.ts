import { z } from "zod";
import { readAuthConfig, type AuthConfig } from "@/lib/auth/config.server";
import { createRequestSupabase, type RequestSupabase } from "@/lib/auth/supabase.server";
import { requirePrincipal } from "@/lib/auth/session.server";
import { AuthFailure } from "@/lib/auth/contracts";
import { canAccessInstitution } from "@/lib/auth/authorization";
import { assertSameOrigin, privateResponse, readJsonBody } from "@/lib/auth/http-utils.server";
import { pageSchema } from "@/lib/workspace/contracts";
import * as c from "./contracts";
const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const messages: Record<string, [number, string]> = {
  P1001: [409, "Some names are still unmarked. Mark everyone before sending."],
  P1002: [400, "Please explain why you are changing saved attendance."],
  P1003: [409, "This record changed. Refresh the list and check it again."],
  P1004: [409, "This attendance has already been sent. Use a correction request to change it."],
  P1005: [400, "Choose a date between the attendance start date and today."],
  P1006: [409, "This entry was removed. Ask the district administrator to restore it."],
  P1007: [400, "Add verified names and mark attendance before sending."],
  P1009: [409, "A correction is waiting for approval. Wait for the decision before sending."],
  42501: [403, "You do not have access to this action."],
  23505: [409, "This ID or request already exists. Check the list before retrying."],
};
export async function handleAttendanceRequest(
  request: Request,
  deps: { config?: () => AuthConfig; client?: (r: Request, c: AuthConfig) => RequestSupabase } = {},
) {
  let session: RequestSupabase | undefined;
  try {
    const url = new URL(request.url);
    const route = url.pathname.slice("/api/attendance/".length);
    const reads = ["meta", "roster", "summary", "days", "changes", "history"];
    const writes: Record<string, [string, z.ZodType, z.ZodType]> = {
      names: ["names", c.namesSchema, z.object({ added: z.number() }).strict()],
      archive: ["archive_name", c.archiveSchema, z.object({ saved: z.literal(true) }).strict()],
      save: ["save", c.saveSchema, z.object({ saved: z.number(), requests: z.number() }).strict()],
      send: ["send", c.sendSchema, c.daySchema],
      review: ["review", c.reviewSchema, c.daySchema],
      decide: ["decide_change", c.decisionSchema, z.object({ saved: z.literal(true) }).strict()],
      "remove-restore": [
        "remove_restore",
        c.removeSchema,
        z.object({ saved: z.literal(true) }).strict(),
      ],
    };
    const read = reads.includes(route);
    if (!read && !writes[route]) return privateResponse(json({ message: "Page not found." }, 404));
    if (request.method !== (read ? "GET" : "POST"))
      return privateResponse(
        new Response(null, { status: 405, headers: { allow: read ? "GET" : "POST" } }),
      );
    const config = (deps.config ?? readAuthConfig)();
    if (!read) assertSameOrigin(request, config);
    session = (deps.client ?? createRequestSupabase)(request, config);
    const principal = await requirePrincipal(session);
    const q = url.searchParams;
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(q.get("page") ?? 1);
    let name = route;
    let args: Record<string, unknown> = {};
    let schema: z.ZodType;
    if (!read) {
      const def = writes[route]!;
      name = def[0];
      args = { p_input: def[1].parse(await readJsonBody(request, 131072)) };
      schema = def[2];
    } else if (route === "meta") schema = c.metaSchema;
    else if (route === "summary") {
      schema = c.summarySchema;
      args = { p_date: c.dateSchema.parse(q.get("date")) };
    } else if (route === "roster") {
      schema = c.rosterSchema;
      args = {
        p_institution_id: z.uuid().parse(q.get("institution")),
        p_date: c.dateSchema.parse(q.get("date")),
        p_type: z.enum(["staff", "student"]).parse(q.get("type") ?? "staff"),
        p_class: z.string().max(80).nullable().parse(q.get("class")),
        p_search: z
          .string()
          .max(100)
          .parse(q.get("search") ?? ""),
        p_page: page,
        p_include_inactive:
          z.enum(["true", "false"]).parse(q.get("inactive") ?? "false") === "true",
      };
    } else if (route === "days") {
      if (z.enum(["true", "false"]).parse(q.get("review") ?? "false") === "true")
        name = "review_days";
      schema = pageSchema(c.daySchema);
      args = {
        p_from: c.dateSchema.parse(q.get("from")),
        p_to: c.dateSchema.parse(q.get("to")),
        p_institution_id: z.uuid().nullable().parse(q.get("institution")),
        p_page: page,
      };
    } else if (route === "changes") {
      name = "requests";
      schema = pageSchema(c.changeSchema);
      args = {
        p_state: z.enum(["pending", "approved", "rejected"]).parse(q.get("state") ?? "pending"),
        p_page: page,
        p_institution_id: z.uuid().nullable().parse(q.get("institution")),
      };
    } else {
      schema = c.historySchema;
      args = { p_mark_id: z.uuid().parse(q.get("mark")), p_page: page };
    }
    const response = await session.client.rpc("nwdcms_att_" + name, args);
    if (response.error) {
      const code = response.error.code;
      const [status, message] =
        messages[code] ??
        (["22023", "23514", "23502", "22P02", "22007", "22008"].includes(code)
          ? [400, "Please check the names, dates, times and required fields."]
          : [503, "Attendance could not be loaded or saved. Please try again."]);
      return privateResponse(json({ message }, status), session.headers);
    }
    const parsed = schema.safeParse(response.data);
    if (!parsed.success)
      return privateResponse(
        json({ message: "The attendance response could not be verified. Please retry." }, 503),
        session.headers,
      );
    // Validate each returned resource as well as the database RLS scope.
    const root = parsed.data as Record<string, unknown>;
    const records = [root, ...(Array.isArray(root["rows"]) ? root["rows"] : [])];
    for (const row of records) {
      if (
        row["institution_id"] &&
        row["district_id"] &&
        !canAccessInstitution(
          principal,
          { id: String(row["institution_id"]), district_id: String(row["district_id"]) },
          "attendance.read",
        )
      )
        throw new AuthFailure("no_access", 403);
    }
    return privateResponse(json(parsed.data, read ? 200 : 201), session.headers);
  } catch (error) {
    if (error instanceof AuthFailure)
      return privateResponse(json({ message: error.message }, error.status), session?.headers);
    if (error instanceof z.ZodError)
      return privateResponse(
        json({ message: "Please check the required fields and filters." }, 400),
        session?.headers,
      );
    return privateResponse(
      json({ message: "Attendance is temporarily unavailable. Please retry." }, 503),
      session?.headers,
    );
  }
}
