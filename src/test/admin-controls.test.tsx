import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccountManagement } from "@/live/account-management";
import type { AccessContext } from "@/lib/auth/contracts";
const district = "10000000-0000-4000-8000-000000000001",
  id = "20000000-0000-4000-8000-000000000001",
  officeId = "30000000-0000-4000-8000-000000000001",
  user = "40000000-0000-4000-8000-000000000001";
const principal: AccessContext = {
  schema_version: 1,
  user_id: user,
  display_name: "DC",
  enabled: true,
  memberships: [
    {
      tenant_id: district,
      tenant_name: "District",
      tenant_kind: "district",
      district_id: district,
      role_code: "dc",
      permissions: ["accounts.manage", "institutions.manage", "institutions.read"],
    },
  ],
  assignments: [],
};
const tenant = {
  id,
  district_id: district,
  name: "Control test school",
  kind: "school",
  code: "12345",
  section: "Male",
  sub_division: "Mirali",
  tehsil: "Mirali",
  office_id: officeId,
  office_name: "Test office",
  account_id: user,
  username: "test-school",
  account_active: true,
  suggested_username: "test-school",
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(action: string) {
  const row = {
    ...tenant,
    ...(action === "create" ? { account_id: null, username: null, account_active: null } : {}),
    ...(action === "activate" ? { account_active: false } : {}),
  };
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      if (path.endsWith("account-status")) row.account_active = body.active;
      return new Response(
        JSON.stringify(
          path.endsWith("accounts") || path.endsWith("password-reset")
            ? {
                account: { account_id: user, tenant_id: id, username: "test-school", active: true },
                temporary_password: "Mango-River-Cloud7!",
              }
            : {
                account: {
                  account_id: user,
                  tenant_id: id,
                  username: "test-school",
                  active: row.account_active,
                },
              },
        ),
        { headers: { "content-type": "application/json" } },
      );
    }
    const rows = path.includes("/offices?")
      ? [{ ...tenant, id: officeId, kind: "office", name: "Test office" }]
      : path.includes("kind=school")
        ? [row]
        : [];
    return new Response(JSON.stringify({ rows, total: rows.length, page: 1, page_size: 20 }), {
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AccountManagement principal={principal} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Schools" }));
  return fetch;
}
describe("reviewed account controls", () => {
  it.each([
    ["reset", "Reset password", "password-reset"],
    ["deactivate", "Deactivate", "account-status"],
    ["activate", "Activate", "account-status"],
    ["create", "Create login", "accounts"],
    ["assign", "Assign office", "assignments"],
  ] as const)(
    "reviews and confirms %s without sending changes early",
    async (action, label, endpoint) => {
      const fetch = show(action);
      fireEvent.click(await screen.findByRole("button", { name: label }));
      const dialog = within(screen.getByRole("dialog"));
      fireEvent.change(dialog.getByLabelText("Reason"), {
        target: { value: "Isolated control verification" },
      });
      if (action === "assign") {
        await waitFor(() => expect(dialog.getByLabelText("Administrative office")).toBeEnabled());
        fireEvent.change(dialog.getByLabelText("Administrative office"), {
          target: { value: officeId },
        });
        fireEvent.change(dialog.getByLabelText("Office access"), { target: { value: "manage" } });
      }
      fireEvent.click(dialog.getByRole("button", { name: "Review change" }));
      expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
      fireEvent.click(dialog.getByRole("button", { name: "Back" }));
      fireEvent.click(dialog.getByRole("button", { name: "Review change" }));
      fireEvent.click(dialog.getByRole("button", { name: "Confirm and save" }));
      await waitFor(() =>
        expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1),
      );
      const [path, request] = fetch.mock.calls.find(([, init]) => init?.method === "POST")!;
      expect(path).toBe("/api/admin/" + endpoint);
      const body = JSON.parse(String(request?.body));
      expect(body.reason).toBe("Isolated control verification");
      if (action === "assign") expect(body.office_id).toBe(officeId);
      else expect(body.tenant_id).toBe(id);
      if (action === "reset" || action === "create") {
        expect(await screen.findByLabelText("New password")).toHaveValue("Mango-River-Cloud7!");
        fireEvent.click(screen.getByRole("button", { name: "I have saved the login details" }));
      }
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    },
  );
});
