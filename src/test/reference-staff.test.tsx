import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReferenceStaff } from "@/live/reference-staff";
import type { AccessContext } from "@/lib/auth/contracts";
import { registerFixture } from "./register-fixture";
const id = "10000000-0000-4000-8000-000000000001",
  copy = "10000000-0000-4000-8000-000000000002";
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
      permissions: ["personnel.read", "institutions.read"],
    },
  ],
  assignments: [],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("source profile grouping", () => {
  it("displays identical source copies once and keeps every source row visible in the profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (path: string) =>
          new Response(
            JSON.stringify(
              path.includes("/register?")
                ? registerFixture()
                : {
                    rows: [
                      {
                        id,
                        district_id: id,
                        name: "Repeated source person",
                        designation: "Source role",
                        contact: null,
                        institution_name: "Source facility",
                        institution_id: id,
                        sub_division: "Mirali",
                        tehsil: "Mirali",
                        source_record: {
                          name: "Repeated source person",
                          serial: 1669,
                          jobDescription: "Original duties",
                        },
                        source_rows: [
                          { id, serial: 1669 },
                          { id: copy, serial: 1680 },
                        ],
                      },
                    ],
                    total: 1,
                    source_total: 2,
                    repeated_rows: 1,
                    linked: 1,
                    unmatched: 0,
                    page: 1,
                    page_size: 10,
                  },
            ),
            { headers: { "content-type": "application/json" } },
          ),
      ),
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReferenceStaff principal={principal} onDirty={() => {}} />
      </QueryClientProvider>,
    );
    const record = await screen.findByRole("button", { name: "Repeated source person" });
    expect(screen.getAllByRole("button", { name: "Repeated source person" })).toHaveLength(1);
    expect(record.closest("tr")).toHaveTextContent("1669, 1680");
    fireEvent.click(record);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/1669, 1680/)).toBeInTheDocument();
    expect(dialog.getByText("Original duties")).toBeInTheDocument();
  });
});
