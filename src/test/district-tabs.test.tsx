import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OperationalWorkspace } from "@/live/workspace-dashboard";
import { registerFixture } from "./register-fixture";
import type { AccessContext } from "@/lib/auth/contracts";
import type { WorkspaceView } from "@/lib/workspace/contracts";
const id = "10000000-0000-4000-8000-000000000001";
function principal(kind: "district" | "office"): AccessContext {
  return {
    schema_version: 1,
    user_id: id,
    display_name: "Administrator",
    enabled: true,
    memberships: [
      {
        tenant_id: id,
        tenant_name: "District office",
        tenant_kind: kind,
        district_id: id,
        role_code: kind === "district" ? "dc" : "office_manage",
        permissions: [
          "institutions.read",
          "institutions.manage",
          "personnel.read",
          "attendance.read",
          "attendance.record",
          "attendance.approve",
        ],
      },
    ],
    assignments: [],
  };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(view: WorkspaceView = "schools", kind: "district" | "office" = "district") {
  const fetch = vi.fn(
    async (path: string) =>
      new Response(
        JSON.stringify(
          path.includes("/attendance/meta")
            ? { today: "2026-12-15", start_date: "2026-12-14" }
            : path.includes("/register?")
              ? registerFixture()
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
describe("all district tabs alongside attendance", () => {
  it.each(["district", "office"] as const)(
    "shows every original and attendance section for %s",
    async (kind) => {
      show("schools", kind);
      const nav = within(screen.getByRole("navigation", { name: "Primary navigation" }));
      for (const [name, view] of [
        ["Schools", "schools"],
        ["Health facilities", "health"],
        ["Staff", "staff"],
        ["Students", "students"],
        ["Facilities & map", "map"],
        ["Reports inbox", "inbox"],
        ["Review queue", "review"],
        ["Complaints", "complaints"],
        ["Field app", "field-app"],
        ["Attendance dashboard", "attendance-dashboard"],
        ["Mark attendance", "attendance"],
        ["Names for attendance", "names"],
        ["Daily records", "history"],
        ["Change requests", "changes"],
      ] as const)
        expect(nav.getByRole("link", { name })).toHaveAttribute("href", "/?view=" + view);
      await screen.findByText("No matching institutions");
    },
  );
  it("opens the map with real register controls instead of a missing page", async () => {
    show("map");
    expect(screen.getByRole("heading", { name: "Facilities & map", level: 1 })).toBeInTheDocument();
    await screen.findByText("No recorded locations on this page");
    expect(screen.getByLabelText("Search register")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Health facilities" })).toBeInTheDocument();
  });
  it("opens the focused review queue and lets users switch to correction requests", async () => {
    const fetch = show("review");
    await screen.findByText("No attendance waiting for checking");
    expect(fetch.mock.calls.some(([p]) => p.includes("review=true"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Change requests" }));
    await screen.findByText("No change requests here");
  });
  it("keeps both attendance and earlier reports in the inbox", async () => {
    show("inbox");
    await screen.findByRole("heading", { name: "Daily attendance records" });
    fireEvent.click(screen.getByRole("button", { name: "Earlier reports" }));
    await screen.findByText("No earlier summary reports");
  });
  it("provides complaint creation with institution selection and reviewed saving", async () => {
    show("complaints");
    await screen.findByText("No complaints recorded yet");
    fireEvent.click(screen.getByRole("button", { name: "New complaint" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review complaint" })).toBeDisabled();
    await screen.findByText("No matching institutions");
  });
  it("opens the field reporting form with saved-attendance shortcuts", async () => {
    show("field-app");
    await screen.findByText("Choose a school or health facility");
    expect(screen.getByRole("link", { name: "Saved attendance" })).toHaveAttribute(
      "href",
      "/?view=history",
    );
  });
});
