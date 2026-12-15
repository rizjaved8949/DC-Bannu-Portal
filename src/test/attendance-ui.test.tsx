import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AttendanceWorkspace } from "@/live/attendance";
import type { AccessContext } from "@/lib/auth/contracts";
const id = "10000000-0000-4000-8000-000000000001";
const principal: AccessContext = {
  schema_version: 1,
  user_id: id,
  display_name: "School operator",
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
};
const person = (name: string, n: number) => ({
  id: `20000000-0000-4000-8000-00000000000${n}`,
  institution_id: id,
  district_id: id,
  name,
  person_type: "staff",
  category: "teacher",
  identifier: null,
  class_group: null,
  designation: "Teacher",
  origin: "registered",
  inactive_from: null,
  mark_id: null,
  version: 0,
  status: null,
  check_in: null,
  check_out: null,
  leaves_next_day: false,
  remarks: "",
  deleted: false,
  saved_at: null,
  pending_change: false,
});
const roster = {
  institution_id: id,
  district_id: id,
  institution_name: "Source school",
  kind: "school",
  attendance_date: "2026-12-14",
  rows: [person("Teacher One", 1), person("Teacher Two", 2)],
  total: 2,
  page: 1,
  page_size: 20,
  classes: [],
  counts: { staff: 2, students: 0 },
  pending_changes: 0,
  day: null,
  can_record: true,
  can_manage_names: true,
  can_correct: false,
  can_remove: false,
  can_restore: false,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function show(data = roster, initialType: "staff" | "student" = "staff") {
  const fetch = vi.fn(
    async (path: string, init?: RequestInit) =>
      new Response(
        JSON.stringify(
          path.includes("/meta")
            ? { today: "2026-12-14", start_date: "2026-12-14" }
            : init?.method === "POST"
              ? { saved: 1, requests: 0 }
              : data,
        ),
        { headers: { "content-type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetch);
  const dirty = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AttendanceWorkspace
        principal={principal}
        view="attendance"
        initialType={initialType}
        onDirty={dirty}
      />
    </QueryClientProvider>,
  );
  return { fetch, dirty };
}
describe("simple daily attendance flow", () => {
  it("opens the student tab directly with the class filter and student API query", async () => {
    const f = show({ ...roster, rows: [], total: 0 }, "student");
    await screen.findByLabelText("Class");
    expect(screen.getByRole("button", { name: "Students (0)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(f.fetch.mock.calls.some(([path]) => path.includes("type=student"))).toBe(true);
  });
  it("explains an overnight time error before review or saving", async () => {
    show();
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getByRole("button", { name: "Teacher One: Present" }));
    fireEvent.click(screen.getByText("Times or note (optional)"));
    fireEvent.change(screen.getByLabelText("Teacher One: arrival time"), {
      target: { value: "22:00" },
    });
    fireEvent.change(screen.getByLabelText("Teacher One: leaving time"), {
      target: { value: "06:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("overnight shift");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("keeps everyone unmarked and prevents sending incomplete attendance", async () => {
    show();
    await screen.findByText("Teacher One");
    expect(screen.getAllByText("Not marked")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Send attendance" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Teacher One: Present" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
  it("reviews choices before saving and does not silently overwrite an Absent choice in bulk", async () => {
    const f = show();
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getByRole("button", { name: "Teacher One: Absent" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Mark unmarked people on this page Present" }),
    );
    expect(screen.getByRole("button", { name: "Teacher One: Absent" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Teacher Two: Present" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(f.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Teacher One")).toBeInTheDocument();
    expect(within(dialog).getByText("Absent")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirm & save" })).toBeInTheDocument();
    expect(f.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    await waitFor(() => expect(f.dirty).toHaveBeenCalledWith(true));
  });
  it("provides a class-based student list and a reviewed one-time name form without file uploads", async () => {
    show();
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getByRole("button", { name: "Students (0)" }));
    await screen.findByLabelText("Class");
    fireEvent.click(screen.getByRole("button", { name: "Add names" }));
    expect(screen.getByLabelText("Class / section (required)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review names" })).toBeDisabled();
    expect(document.querySelector("input[type=file]")).toBeNull();
  });
});
