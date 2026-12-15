import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, within, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OperationalWorkspace } from "@/live/workspace-dashboard";
import { registerFixture } from "./register-fixture";
import type { AccessContext } from "@/lib/auth/contracts";
const id = "10000000-0000-4000-8000-000000000001";
const principal = (kind: "district" | "office"): AccessContext => ({
  schema_version: 1,
  user_id: id,
  display_name: kind === "district" ? "Deputy Commissioner" : "Female Office",
  enabled: true,
  memberships: [
    {
      tenant_id: id,
      tenant_name: kind === "district" ? "District" : "Female Office",
      tenant_kind: kind,
      district_id: id,
      role_code: kind === "district" ? "dc" : "office_manage",
      permissions: ["institutions.read", "personnel.read", "attendance.read"],
    },
  ],
  assignments: [],
});
const summary = {
  reporting_date: "2026-12-15",
  schools: 950,
  hospitals: 330,
  operational: 1117,
  male: 717,
  female: 560,
  students: 80730,
  student_records: 938,
  teachers: 3500,
  named_staff: 1871,
  reports_today: 0,
  awaiting_report: 1280,
  pending_review: 0,
  verified: 0,
  staff_present: 0,
  staff_total: 0,
  students_present: 0,
  patients_seen: 0,
  areas: [{ name: "Mirali", total: 100, reported: 0 }],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(
  kind: "district" | "office",
  data = summary,
  view: "overview" | "attendance-dashboard" = "overview",
) {
  const fetch = vi.fn(
    async (path: string) =>
      new Response(
        JSON.stringify(
          path.endsWith("/summary")
            ? data
            : path.includes("/register?")
              ? registerFixture(
                  path.includes("section=Female")
                    ? { ...data, schools: 478, hospitals: 82, named_staff: 300 }
                    : data,
                )
              : { rows: [], total: 0, page: 1, page_size: 20 },
        ),
        { headers: { "content-type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <OperationalWorkspace principal={principal(kind)} view={view} />
    </QueryClientProvider>,
  );
  return fetch;
}
describe("district management and separate attendance dashboards", () => {
  it("updates employee figures with filters and hides old totals while a selection changes", async () => {
    show("district");
    await screen.findByRole("link", { name: /1,871 Linked HR profiles/ });
    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "Female" } });
    expect(
      screen.queryByRole("link", { name: /1,871 Linked HR profiles/ }),
    ).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /300 Linked HR profiles/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /478 Government schools/ })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Department"), { target: { value: "hospital" } });
    expect(screen.getByLabelText("Gender")).toHaveValue("Female");
  });
  it("restores original education, health, staff, enrollment, functional and area figures for the DC", async () => {
    const fetch = show("district");
    await screen.findByRole("heading", { name: "Your district at a glance" });
    const schools = screen.getByRole("link", { name: /950 Government schools/ });
    expect(schools).toHaveAttribute("href", "/?view=schools");
    expect(screen.getByRole("link", { name: /Students enrolled.*80,730/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /1,871 Linked HR profiles/ })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "School register completeness" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Health register completeness" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Institutions by area" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Mirali", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Who is here today?" })).not.toBeInTheDocument();
    expect(fetch.mock.calls.every(([path]) => !path.startsWith("/api/attendance/"))).toBe(true);
    expect(screen.getAllByText("District management system").length).toBeGreaterThan(0);
    expect(screen.queryByText("District attendance management")).not.toBeInTheDocument();
  });
  it("uses the same management overview for offices with only their scoped figures", async () => {
    show("office", {
      ...summary,
      schools: 478,
      hospitals: 82,
      students: 20000,
      student_records: 470,
      named_staff: 300,
      teachers: 900,
      operational: 500,
      male: 0,
      female: 560,
    });
    await screen.findByRole("heading", { name: "Your assigned institutions at a glance" });
    expect(screen.getByRole("heading", { name: "Office dashboard", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /478 Government schools/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /82 Public health facilities/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /950 Government schools/ })).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("link", { name: "Office dashboard" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Attendance dashboard" })).toHaveAttribute(
      "href",
      "/?view=attendance-dashboard",
    );
  });
  it("keeps the attendance dashboard distinct and does not render register totals there", async () => {
    show("district", summary, "attendance-dashboard");
    expect(
      screen.getByRole("heading", { name: "Attendance dashboard", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your district at a glance" }),
    ).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("link", { name: "Attendance dashboard" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
