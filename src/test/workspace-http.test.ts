// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { handleWorkspaceRequest } from "@/lib/workspace/http.server";
import type { AccessContext } from "@/lib/auth/contracts";
import type { RequestSupabase } from "@/lib/auth/supabase.server";
const district = "10000000-0000-4000-8000-000000000001";
const office = "20000000-0000-4000-8000-000000000001";
const institution = "30000000-0000-4000-8000-000000000001";
const user = "40000000-0000-4000-8000-000000000001";
const requestId = "60000000-0000-4000-8000-000000000001";
const principal: AccessContext = {
  schema_version: 1,
  user_id: user,
  display_name: "Assigned officer",
  enabled: true,
  memberships: [
    {
      tenant_id: office,
      tenant_name: "Office",
      tenant_kind: "office",
      district_id: district,
      role_code: "office_manage",
      permissions: [
        "institutions.read",
        "attendance.read",
        "attendance.record",
        "attendance.approve",
        "personnel.read",
      ],
    },
  ],
  assignments: [
    {
      office_id: office,
      institution_id: institution,
      district_id: district,
      permissions: [
        "institutions.read",
        "attendance.read",
        "attendance.record",
        "attendance.approve",
        "personnel.read",
      ],
    },
  ],
};
const row = {
  id: institution,
  district_id: district,
  name: "Source school",
  kind: "school",
  code: "123",
  section: "Female",
  sub_division: null,
  tehsil: null,
  location: null,
  operational: true,
  office_name: "Office",
  account_active: true,
  source_record: { students: 100 },
};
const report = {
  id: requestId,
  district_id: district,
  institution_id: institution,
  institution_name: "Source school",
  kind: "school",
  section: "Female",
  report_date: "2026-12-14",
  submitted_at: "2026-12-14T09:00:00Z",
  staff_present: 4,
  staff_total: 5,
  students_present: 80,
  students_total: 100,
  patients_seen: null,
  notes: "",
  status: "received",
  can_review: true,
};
function fixture(
  data: unknown = { rows: [row], total: 1, page: 1, page_size: 20 },
  context = principal,
) {
  const getUser = vi.fn().mockResolvedValue({ data: { user: { id: user } }, error: null });
  const rpc = vi.fn(async (name: string) => ({
    data: name === "nwdcms_access_context" ? context : data,
    error: null,
  }));
  const scope = {
    client: { auth: { getUser }, rpc },
    headers: new Headers(),
  } as unknown as RequestSupabase;
  return {
    getUser,
    rpc,
    dependencies: {
      config: () => ({
        origin: "https://attendance.example",
        supabaseUrl: "https://project.supabase.co",
        publishableKey: "sb_publishable_test",
        secureCookies: true,
      }),
      client: () => scope,
    },
  };
}
const get = (path: string) => new Request("https://attendance.example/api/workspace/" + path);
const post = (path: string, body: unknown, origin = "https://attendance.example") =>
  new Request("https://attendance.example/api/workspace/" + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
describe("scoped workspace endpoints", () => {
  it("returns only assigned institution data with private responses", async () => {
    const f = fixture();
    const response = await handleWorkspaceRequest(get("institutions?kind=school"), f.dependencies);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json()).rows[0].name).toBe("Source school");
  });
  it("rejects a foreign institution even if an RPC incorrectly returns it", async () => {
    const f = fixture({ rows: [{ ...row, id: requestId }], total: 1, page: 1, page_size: 20 });
    expect(
      (await handleWorkspaceRequest(get("institutions?kind=school"), f.dependencies)).status,
    ).toBe(403);
  });
  it("rejects cross-district and unassigned detail URLs", async () => {
    const f = fixture({ ...row, district_id: requestId });
    expect(
      (await handleWorkspaceRequest(get("institution?id=" + institution), f.dependencies)).status,
    ).toBe(403);
  });
  it("requires a verified session before accessing registers", async () => {
    const f = fixture();
    f.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    expect((await handleWorkspaceRequest(get("staff"), f.dependencies)).status).toBe(401);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each(["Mixed", "Other", "Unspecified"])(
    "rejects an unsupported gender filter: %s",
    async (section) => {
      const f = fixture();
      expect(
        (
          await handleWorkspaceRequest(
            get("institutions?kind=school&section=" + section),
            f.dependencies,
          )
        ).status,
      ).toBe(400);
      expect(f.rpc.mock.calls.map(([name]) => name)).toEqual(["nwdcms_access_context"]);
    },
  );
  it("does not expose unmatched personnel rows to an office", async () => {
    const f = fixture({
      rows: [
        {
          id: requestId,
          district_id: district,
          name: "Unmatched staff",
          designation: null,
          contact: null,
          source_record: {},
          institution_name: "Original source name",
          institution_id: null,
          sub_division: null,
          tehsil: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    expect((await handleWorkspaceRequest(get("staff"), f.dependencies)).status).toBe(403);
  });
  it("retires aggregate submissions while preserving existing reports", async () => {
    const f = fixture();
    const response = await handleWorkspaceRequest(
      post("submit", {
        institution_id: institution,
        request_id: requestId,
        staff_present: 10,
        staff_total: 2,
        students_present: 1,
        students_total: 2,
        patients_seen: null,
        notes: "",
      }),
      f.dependencies,
    );
    expect(response.status).toBe(410);
    expect(f.rpc.mock.calls.map(([name]) => name)).toEqual(["nwdcms_access_context"]);
  });
  it("rejects cross-site submissions before authentication or database calls", async () => {
    const f = fixture();
    expect(
      (await handleWorkspaceRequest(post("submit", {}, "https://attacker.example"), f.dependencies))
        .status,
    ).toBe(403);
    expect(f.getUser).not.toHaveBeenCalled();
  });
  it("validates RPC response shapes and masks database errors", async () => {
    const f = fixture({ private_token: "not a valid register" });
    expect((await handleWorkspaceRequest(get("staff"), f.dependencies)).status).toBe(503);
    const original = f.rpc.getMockImplementation()!;
    f.rpc.mockImplementation(async (name) =>
      name === "nwdcms_access_context"
        ? original(name)
        : ({ data: null, error: { code: "XX000", message: "private database detail" } } as never),
    );
    const response = await handleWorkspaceRequest(get("staff"), f.dependencies);
    expect(await response.text()).not.toContain("private database detail");
  });
});
