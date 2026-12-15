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
function show(
  data: unknown = roster,
  initialType: "staff" | "student" = "staff",
  view: "attendance" | "names" = "attendance",
) {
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
        view={view}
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
  it("confirms only the chosen people and clears unsaved choices after a successful save", async () => {
    const f = show();
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getByRole("button", { name: "Teacher One: Present" }));
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("button", { name: "Teacher One: Present" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm & save" }),
    );
    await screen.findByText(/Saved attendance for 1 person/);
    const calls = f.fetch.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe("/api/attendance/save");
    expect(JSON.parse(String(calls[0]![1]!.body))).toMatchObject({
      institution_id: id,
      attendance_date: "2026-12-14",
      correction_confirmed: false,
      rows: [{ person_id: person("Teacher One", 1).id, expected_version: 0, status: "present" }],
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo unsaved choices" })).not.toBeInTheDocument();
    expect(f.dirty).toHaveBeenLastCalledWith(false);
  });
  it("retains a failed save for retry instead of losing the user's attendance choices", async () => {
    const f = show();
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getByRole("button", { name: "Teacher One: Absent" }));
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    f.fetch.mockImplementationOnce(
      async () =>
        new Response(JSON.stringify({ message: "Connection interrupted. Please try again." }), {
          status: 503,
        }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm & save" }),
    );
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "Connection interrupted",
    );
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("button", { name: "Teacher One: Absent" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Review & save" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm & save" }),
    );
    await screen.findByText(/Saved attendance for 1 person/);
    const posts = f.fetch.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(2);
    expect(JSON.parse(String(posts[1]![1]!.body)).rows[0].status).toBe("absent");
  });
  it("sends a complete day only after confirmation, using the displayed record version", async () => {
    const day = {
      id,
      institution_id: id,
      district_id: id,
      institution_name: "Source school",
      kind: "school",
      attendance_date: "2026-12-14",
      state: "draft",
      review_state: "received",
      revision: 0,
      last_submitted_at: null,
      updated_at: "2026-12-14T09:00:00Z",
      total: 2,
      marked: 2,
      present: 2,
      absent: 0,
      late: 0,
      leave: 0,
      half_day: 0,
      on_duty: 0,
      holiday: 0,
      can_review: false,
    };
    const f = show({ ...roster, day });
    fireEvent.click(await screen.findByRole("button", { name: "Send attendance" }));
    expect(f.fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm & send" }),
    );
    await screen.findByText(
      "Attendance sent. Your office and the DC can now check the complete day.",
    );
    const post = f.fetch.mock.calls.find(
      ([path, init]) => path === "/api/attendance/send" && init?.method === "POST",
    )!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({
      institution_id: id,
      attendance_date: "2026-12-14",
      expected_updated_at: day.updated_at,
    });
  });
  it("keeps student names and class when editing the preview, then confirms the correct class list", async () => {
    const f = show({ ...roster, rows: [], total: 0 }, "student");
    fireEvent.click(await screen.findByRole("button", { name: "Add names" }));
    fireEvent.change(screen.getByLabelText("Class / section (required)"), {
      target: { value: "Class 3 A" },
    });
    fireEvent.change(screen.getByLabelText("Full names — one name on each line"), {
      target: { value: "Student One\nStudent Two" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review names" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit names" }));
    expect(screen.getByLabelText("Class / section (required)")).toHaveValue("Class 3 A");
    expect(screen.getByLabelText("Full names — one name on each line")).toHaveValue(
      "Student One\nStudent Two",
    );
    fireEvent.click(screen.getByRole("button", { name: "Review names" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm & add names" }));
    await screen.findByText("Names added. You can now mark their attendance.");
    const post = f.fetch.mock.calls.find(
      ([path, init]) => path === "/api/attendance/names" && init?.method === "POST",
    )!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({
      institution_id: id,
      category: "student",
      class_group: "Class 3 A",
      people: [
        { name: "Student One", identifier: null },
        { name: "Student Two", identifier: null },
      ],
    });
  });
  it.each([false, true])(
    "requires a reason and preserves the version when removing/restoring attendance (removed=%s)",
    async (deleted) => {
      const saved = {
        ...person("Teacher One", 1),
        status: "present",
        mark_id: "30000000-0000-4000-8000-000000000001",
        version: 3,
        saved_at: "2026-12-14T09:00:00Z",
        deleted,
      };
      const f = show({ ...roster, rows: [saved], total: 1, can_remove: true, can_restore: true });
      fireEvent.click(
        await screen.findByRole("button", { name: deleted ? "Restore entry" : "Remove entry" }),
      );
      expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Reason (required)"), {
        target: { value: "Checked the original signed attendance register" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await screen.findByText("Saved. Earlier records remain available.");
      const post = f.fetch.mock.calls.find(
        ([path, init]) => path === "/api/attendance/remove-restore" && init?.method === "POST",
      )!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        mark_id: saved.mark_id,
        expected_version: 3,
        action: deleted ? "restore" : "remove",
        reason: "Checked the original signed attendance register",
      });
    },
  );
  it("archives a person from future lists only after a reason and explicit confirmation", async () => {
    const f = show(roster, "staff", "names");
    await screen.findByText("Teacher One");
    fireEvent.click(screen.getAllByRole("button", { name: "Person has left" })[0]!);
    expect(screen.getByRole("dialog")).toHaveTextContent("They will leave the list from tomorrow");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason (required)"), {
      target: { value: "Transferred out after verification with the school" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText("Saved. Earlier records remain available.");
    const post = f.fetch.mock.calls.find(
      ([path, init]) => path === "/api/attendance/archive" && init?.method === "POST",
    )!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({
      person_id: person("Teacher One", 1).id,
      reason: "Transferred out after verification with the school",
    });
  });
});
