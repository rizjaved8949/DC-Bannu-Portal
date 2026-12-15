import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccountManagement } from "@/live/account-management";
import { OperationalWorkspace } from "@/live/workspace-dashboard";
import { officeInputSchema } from "@/lib/admin/contracts";
import { registerFixture } from "./register-fixture";
import type { AccessContext } from "@/lib/auth/contracts";
const id = "10000000-0000-4000-8000-000000000001";
const dc: AccessContext = {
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
      permissions: ["accounts.manage", "institutions.read", "institutions.manage"],
    },
  ],
  assignments: [],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(element: React.ReactNode) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(registerFixture()), {
          headers: { "content-type": "application/json" },
        }),
    ),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {element}
    </QueryClientProvider>,
  );
}
describe("workspace access and form controls", () => {
  it("removes institution upload controls and provides Male/Female office choices only", async () => {
    show(<AccountManagement principal={dc} />);
    expect(screen.queryByText("Import the existing institutions")).not.toBeInTheDocument();
    expect(document.querySelector("input[type=file]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New office" }));
    const select = screen.getByLabelText("Gender");
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual(["Male", "Female"]);
  });
  it.each(["Mixed", "Other", "Unspecified"])(
    "rejects non-Male/Female office creation: %s",
    (section) => {
      expect(
        officeInputSchema.safeParse({
          district_id: id,
          name: "New office",
          section,
          sub_division: null,
          management: "view",
          reason: "Create the office",
          request_id: id,
        }).success,
      ).toBe(false);
    },
  );
  it("gives the DC dashboard navigation to all district directories and incoming data", async () => {
    show(<OperationalWorkspace principal={dc} view="schools" />);
    expect(screen.getByRole("link", { name: "District dashboard" })).toHaveAttribute(
      "href",
      "/?view=overview",
    );
    expect(screen.getAllByRole("link", { name: "Attendance dashboard" })[0]).toHaveAttribute(
      "href",
      "/?view=attendance-dashboard",
    );
    expect(screen.getByRole("link", { name: "Administrative offices" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Daily records" })).toHaveAttribute(
      "href",
      "/?view=history",
    );
    expect(document.querySelector("input[type=file]")).toBeNull();
    await waitFor(() => expect(screen.getByText("No matching institutions")).toBeInTheDocument());
  });
});
