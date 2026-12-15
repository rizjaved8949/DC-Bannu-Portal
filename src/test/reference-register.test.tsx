import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReferenceRegister } from "@/live/reference-register";
import type { AccessContext } from "@/lib/auth/contracts";
import { registerFixture } from "./register-fixture";
const id = "10000000-0000-4000-8000-000000000001";
const principal: AccessContext = {
  schema_version: 1,
  user_id: id,
  display_name: "DC",
  enabled: true,
  memberships: [
    {
      tenant_id: id,
      tenant_name: "District",
      tenant_kind: "district",
      district_id: id,
      role_code: "dc",
      permissions: ["institutions.read"],
    },
  ],
  assignments: [],
};
const row = {
  id,
  district_id: id,
  name: "Verified source school",
  kind: "school",
  code: "64025",
  section: "Male",
  sub_division: "Miranshah",
  tehsil: "Datta Khel",
  location: "Recorded village",
  operational: true,
  office_name: "Male Office",
  account_active: true,
  source_record: {
    serial: 1,
    students: 590,
    teachers: null,
    principal: "Source principal",
    status: "Functional",
    level: "High",
    village: "Recorded village",
    deoRemark: "Original office remark",
    tehsilStated: false,
    inspectionNote: "Additional supplied source field",
  },
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(institution?: string, recordTab?: string) {
  const data = {
    ...registerFixture({ schools: 1, students: 590, student_records: 1 }),
    rows: [row],
    facets: { sub_division: ["Miranshah"], tehsil: ["Datta Khel"], category: ["High"] },
  };
  const fetch = vi.fn(
    async (path: string) =>
      new Response(JSON.stringify(path.includes("/institution?") ? row : data), {
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ReferenceRegister
        principal={principal}
        kind="school"
        institution={institution}
        recordTab={recordTab}
        onDirty={() => {}}
      />
    </QueryClientProvider>,
  );
  return fetch;
}
describe("reference register navigation and source integrity", () => {
  it("wires print and current-page CSV export controls", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const create = vi.fn(() => "blob:test-export"),
      revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    show();
    await screen.findByRole("link", { name: "Verified source school" });
    fireEvent.click(screen.getByRole("button", { name: "Print / PDF" }));
    expect(print).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Export this page" }));
    expect(create).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:test-export");
    print.mockRestore();
    click.mockRestore();
  });
  it("shows source columns, preserves unknown figures and opens the full record through a bookmarkable link", async () => {
    show();
    const link = await screen.findByRole("link", { name: "Verified source school" });
    expect(link).toHaveAttribute("href", `/?view=schools&institution=${id}`);
    const row = link.closest("tr")!;
    expect(within(row).getByText("590")).toBeInTheDocument();
    expect(row.querySelector('[data-label="Teachers"]')).toHaveTextContent("Not supplied");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });
  it("sends bounded pagination and all register filters to the scoped reader", async () => {
    const fetch = show();
    await screen.findByRole("link", { name: "Verified source school" });
    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "Female" } });
    fireEvent.change(screen.getByLabelText("School level"), { target: { value: "High" } });
    fireEvent.change(await screen.findByLabelText("Rows per page"), { target: { value: "50" } });
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(([path]) => {
          const q = new URL(path, "https://example.test").searchParams;
          return (
            q.get("section") === "Female" &&
            q.get("category") === "High" &&
            q.get("size") === "50" &&
            q.get("page") === "1"
          );
        }),
      ).toBe(true),
    );
  });
  it("restores all school record tabs without reading attendance for a source-only page", async () => {
    const fetch = show(id, "register");
    await screen.findByRole("heading", { name: "Verified source school" });
    const nav = within(screen.getByRole("navigation", { name: "Institution record sections" }));
    for (const [key, label] of [
      ["register", "Register"],
      ["today", "Today"],
      ["history", "Attendance history"],
      ["students", "Students"],
      ["staff", "Staff attendance"],
      ["profile", "Institution record"],
    ] as const)
      expect(nav.getByRole("link", { name: label })).toHaveAttribute(
        "href",
        `/?view=schools&institution=${id}&recordTab=${key}`,
      );
    expect(screen.getAllByText("Original office remark").length).toBeGreaterThan(0);
    expect(screen.getByText("Additional supplied source field")).toBeInTheDocument();
    expect(screen.getByText("Inspection Note")).toBeInTheDocument();
    expect(screen.getByText("No — location wording retained below")).toBeInTheDocument();
    expect(fetch.mock.calls.every(([path]) => !path.startsWith("/api/attendance/"))).toBe(true);
  });
});
