// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { handleAttendanceRequest } from "@/lib/attendance/http.server";
import type { RequestSupabase } from "@/lib/auth/supabase.server";
const id = "10000000-0000-4000-8000-000000000001",
  other = "20000000-0000-4000-8000-000000000002";
function fixture(data: unknown = { saved: 1, requests: 0 }) {
  const getUser = vi.fn().mockResolvedValue({ data: { user: { id } }, error: null });
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === "nwdcms_access_context"
        ? {
            schema_version: 1,
            user_id: id,
            display_name: "Institution",
            enabled: true,
            memberships: [
              {
                tenant_id: id,
                tenant_name: "School",
                tenant_kind: "school",
                district_id: id,
                role_code: "institution_manage",
                permissions: ["attendance.read", "attendance.record", "personnel.manage"],
              },
            ],
            assignments: [],
          }
        : data,
    error: null,
  }));
  return {
    getUser,
    rpc,
    deps: {
      config: () => ({
        origin: "https://attendance.example",
        supabaseUrl: "https://project.supabase.co",
        publishableKey: "test",
        secureCookies: true,
      }),
      client: () =>
        ({
          client: { auth: { getUser }, rpc },
          headers: new Headers(),
        }) as unknown as RequestSupabase,
    },
  };
}
const get = (path: string) => new Request("https://attendance.example/api/attendance/" + path);
const post = (body: unknown, origin = "https://attendance.example") =>
  new Request("https://attendance.example/api/attendance/save", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const input = {
  institution_id: id,
  attendance_date: "2026-12-14",
  request_id: id,
  reason: "Initial attendance entry",
  correction_confirmed: false,
  rows: [
    {
      person_id: id,
      expected_version: 0,
      status: "present",
      check_in: null,
      check_out: null,
      leaves_next_day: false,
      remarks: "",
    },
  ],
};
describe("named attendance endpoint security", () => {
  it("uses a separate bounded RPC for the pending review queue", async () => {
    const f = fixture({ rows: [], total: 0, page: 1, page_size: 20 });
    const r = await handleAttendanceRequest(
      get("days?from=2026-12-14&to=2026-12-15&review=true"),
      f.deps,
    );
    expect(r.status).toBe(200);
    expect(f.rpc).toHaveBeenLastCalledWith("nwdcms_att_review_days", {
      p_from: "2026-12-14",
      p_to: "2026-12-15",
      p_institution_id: null,
      p_page: 1,
    });
  });
  it("requires verified Auth before database access", async () => {
    const f = fixture();
    f.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await handleAttendanceRequest(get("meta"), f.deps)).status).toBe(401);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("rejects cross-site mutations before Auth", async () => {
    const f = fixture();
    expect(
      (await handleAttendanceRequest(post(input, "https://attacker.example"), f.deps)).status,
    ).toBe(403);
    expect(f.getUser).not.toHaveBeenCalled();
  });
  it("saves only bounded named rows without client authorization fields", async () => {
    const f = fixture();
    const r = await handleAttendanceRequest(post(input), f.deps);
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(f.rpc).toHaveBeenLastCalledWith("nwdcms_att_save", { p_input: input });
    expect((await handleAttendanceRequest(post({ ...input, role: "dc" }), f.deps)).status).toBe(
      400,
    );
    expect(
      (
        await handleAttendanceRequest(
          post({ ...input, rows: Array(101).fill(input.rows[0]) }),
          f.deps,
        )
      ).status,
    ).toBe(400);
  });
  it("validates seven status words and rejects invented states", async () => {
    const f = fixture();
    expect(
      (
        await handleAttendanceRequest(
          post({ ...input, rows: [{ ...input.rows[0], status: "unmarked" }] }),
          f.deps,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleAttendanceRequest(
          post({ ...input, rows: [{ ...input.rows[0], check_in: "25:00" }] }),
          f.deps,
        )
      ).status,
    ).toBe(400);
  });
  it("rejects foreign resources even if a read RPC incorrectly returns one", async () => {
    const f = fixture({
      institution_id: other,
      district_id: id,
      person_name: "Foreign person",
      rows: [],
      total: 0,
      page: 1,
      page_size: 20,
    });
    expect((await handleAttendanceRequest(get("history?mark=" + other), f.deps)).status).toBe(403);
  });
  it("returns safe stale-record feedback without database details", async () => {
    const f = fixture();
    const original = f.rpc.getMockImplementation()!;
    f.rpc.mockImplementation(async (name) =>
      name === "nwdcms_access_context"
        ? original(name)
        : ({ data: null, error: { code: "P1003", message: "private detail" } } as never),
    );
    const r = await handleAttendanceRequest(post(input), f.deps);
    expect(r.status).toBe(409);
    expect(await r.text()).not.toContain("private detail");
  });
  it("rejects malformed responses and invalid filters", async () => {
    const f = fixture({ secret: "private detail" });
    expect((await handleAttendanceRequest(get("meta"), f.deps)).status).toBe(503);
    expect(
      (await handleAttendanceRequest(get("roster?institution=not-a-uuid&date=2026-12-14"), f.deps))
        .status,
    ).toBe(400);
    expect((await handleAttendanceRequest(get("names"), f.deps)).status).toBe(405);
  });
});
