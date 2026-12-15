import { useEffect, useState, useCallback, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  X,
  Clock3,
  CalendarDays,
  Users,
  UserPlus,
  ArrowRight,
  ClipboardCheck,
  BookOpen,
  History,
  ShieldCheck,
  Send,
  Search,
  Undo2,
  CheckCircle2,
  Briefcase,
  Sun,
  Minus,
  RefreshCw,
} from "lucide-react";
import { z } from "zod";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusGlyph } from "@/components/dcms/status";
import type { AccessContext } from "@/lib/auth/contracts";
import { institutionSchema, pageSchema } from "@/lib/workspace/contracts";
import * as c from "@/lib/attendance/contracts";
import { attendanceLink, formatAttendanceDate, reviewRangeStart } from "@/lib/attendance/links";
import { attendanceValueIssue } from "@/lib/attendance/validation";

async function attendanceApi(path: string, body?: unknown): Promise<unknown> {
  const r = await fetch("/api/attendance/" + path, {
    credentials: "same-origin",
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok)
    throw new Error(data?.message ?? "Could not load or save attendance. Please try again.");
  return data;
}
const number = (n: number) => n.toLocaleString("en-GB");
const labels = {
  teacher: "Teachers",
  school_support: "Other school staff",
  student: "Students",
  doctor: "Doctors",
  nurse: "Nurses",
  paramedic: "Paramedics",
  administration: "Office staff",
  support: "Support staff",
  health_staff: "Health staff",
};
const icons = {
  present: Check,
  absent: X,
  late: Clock3,
  leave: CalendarDays,
  half_day: Minus,
  on_duty: Briefcase,
  holiday: Sun,
};
export function AttendanceBadge({ status }: { status: c.AttendanceValue["status"] | null }) {
  const Icon = status ? icons[status] : Minus;
  return (
    <span className={`att-status att-${status ?? "unmarked"}`}>
      <Icon size={16} />
      {status ? c.statusLabels[status] : "Not marked"}
    </span>
  );
}
function Loading() {
  return (
    <div className="live-loading" role="status" aria-label="Loading attendance">
      <span />
      <span />
      <span />
    </div>
  );
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="att-empty">
      <ClipboardCheck size={36} />
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  );
}
function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="att-notice att-error" role="alert">
      <p>{error.message}</p>
      <button className="auth-secondary" onClick={retry}>
        <RefreshCw size={16} />
        Try again
      </button>
    </div>
  );
}
function Pages({
  page,
  total,
  onChange,
  disabled = false,
}: {
  page: number;
  total: number;
  onChange: (p: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="account-pagination">
      <span>
        {number(total)} names / records · Page {page} of {Math.max(1, Math.ceil(total / 20))}
      </span>
      <div>
        <button
          className="auth-secondary"
          disabled={disabled || page === 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <button
          className="auth-secondary"
          disabled={disabled || page * 20 >= total}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function DayBadge({ day }: { day: c.AttendanceDay | null }) {
  return day?.state === "submitted" ? (
    <span
      className={`att-status ${day.review_state === "verified" ? "att-present" : day.review_state === "rejected" ? "att-absent" : "att-late"}`}
    >
      <StatusGlyph status={day.review_state} />
      {day.review_state === "verified"
        ? "Checked"
        : day.review_state === "rejected"
          ? "Needs correction"
          : "Sent for checking"}
    </span>
  ) : (
    <span className="att-status att-unmarked">
      <StatusGlyph status="draft" />
      Not sent yet
    </span>
  );
}
function Totals({ day }: { day: Pick<c.AttendanceDay, (typeof c.attendanceStatuses)[number]> }) {
  return (
    <div className="att-totals">
      {c.attendanceStatuses.map((status) => (
        <div key={status}>
          <AttendanceBadge status={status} />
          <strong className="num">{number(day[status])}</strong>
        </div>
      ))}
    </div>
  );
}

export function AttendanceWorkspace({
  principal,
  view,
  institution: initialInstitution,
  day: initialDay,
  onDirty,
  initialType = "staff",
}: {
  principal: AccessContext;
  view: string;
  institution?: string | undefined;
  day?: string | undefined;
  onDirty: (v: boolean) => void;
  initialType?: "staff" | "student";
}) {
  const meta = useQuery({
    queryKey: ["attendance", principal.user_id, "meta"],
    queryFn: async () => c.metaSchema.parse(await attendanceApi("meta")),
    retry: 1,
  });
  if (meta.isPending) return <Loading />;
  if (meta.isError) return <Failure error={meta.error} retry={() => void meta.refetch()} />;
  return (
    <AttendanceBody
      key={view}
      principal={principal}
      view={view}
      initialInstitution={initialInstitution}
      initialDay={initialDay}
      meta={meta.data}
      onDirty={onDirty}
      initialType={initialType}
    />
  );
}
function AttendanceBody({
  principal,
  view,
  initialInstitution,
  initialDay,
  meta,
  onDirty,
  initialType,
}: {
  principal: AccessContext;
  view: string;
  initialInstitution?: string | undefined;
  initialDay?: string | undefined;
  meta: z.infer<typeof c.metaSchema>;
  onDirty: (v: boolean) => void;
  initialType: "staff" | "student";
}) {
  const own = principal.memberships.find(
    (m) => m.tenant_kind === "school" || m.tenant_kind === "hospital",
  );
  const [institution, setInstitution] = useState(own?.tenant_id ?? initialInstitution ?? "");
  const [day, setDay] = useState(
    initialDay &&
      c.dateSchema.safeParse(initialDay).success &&
      initialDay >= meta.start_date &&
      initialDay <= meta.today
      ? initialDay
      : meta.today,
  );
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(
    (v: boolean) => {
      setDirty(v);
      onDirty(v);
    },
    [onDirty],
  );
  useEffect(() => () => onDirty(false), [onDirty]);
  if (view === "attendance-dashboard" || view === "overview")
    return (
      <Today
        principal={principal}
        date={day}
        meta={meta}
        setDate={setDay}
        institution={own?.tenant_id}
        ownKind={own?.tenant_kind}
      />
    );
  if (view === "history" || view === "review")
    return (
      <AttendanceHistory
        principal={principal}
        meta={meta}
        date={day}
        institution={institution || undefined}
        reviewOnly={view === "review"}
      />
    );
  if (view === "changes")
    return <Changes principal={principal} institution={institution || undefined} />;
  return (
    <div className="att-stack">
      {!own && (
        <section className="panel att-select-institution">
          <div>
            <p className="page-eyebrow">Step 1</p>
            <h2>
              {initialType === "student" ? "Choose a school" : "Choose a school or health facility"}
            </h2>
          </div>
          {institution ? (
            <button className="auth-secondary" disabled={dirty} onClick={() => setInstitution("")}>
              Choose another institution
            </button>
          ) : null}
          {!institution && (
            <InstitutionPicker
              principal={principal}
              onSelect={setInstitution}
              onlyKind={initialType === "student" ? "school" : undefined}
            />
          )}
        </section>
      )}
      {institution ? (
        <>
          <div className="panel att-datebar">
            <div>
              <CalendarDays />
              <label htmlFor="attendance-date">Attendance date</label>
            </div>
            <input
              id="attendance-date"
              type="date"
              value={day}
              min={meta.start_date}
              max={meta.today}
              disabled={dirty}
              onChange={(e) => {
                if (e.target.value) setDay(e.target.value);
              }}
            />
            <span>Choose the day you are marking</span>
          </div>
          <Roster
            key={`${institution}-${day}-${view}`}
            principal={principal}
            institution={institution}
            date={day}
            mode={view === "names" ? "names" : "mark"}
            initialType={initialType}
            onDirty={markDirty}
          />
        </>
      ) : null}
    </div>
  );
}
function Today({
  principal,
  date,
  meta,
  setDate,
  institution,
  ownKind,
}: {
  principal: AccessContext;
  date: string;
  meta: z.infer<typeof c.metaSchema>;
  setDate: (v: string) => void;
  institution?: string | undefined;
  /** Own institution kind, so a hospital is never shown school wording. */
  ownKind?: "district" | "office" | "school" | "hospital" | undefined;
}) {
  const q = useQuery({
    queryKey: ["attendance", principal.user_id, "summary", date],
    queryFn: async () => c.summarySchema.parse(await attendanceApi("summary?date=" + date)),
    refetchInterval: 30000,
    retry: 1,
  });
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failure error={q.error} retry={() => void q.refetch()} />;
  const s = q.data;
  return (
    <div className="att-stack">
      <section className="panel att-welcome">
        <div>
          <p className="page-eyebrow">A clear picture, every day</p>
          <h2>Who is here today?</h2>
          <p>
            Mark each person by name. Saved attendance is visible to your supervising office and the
            DC.
          </p>
          <a className="auth-primary" href={attendanceLink("attendance", institution, date)}>
            <ClipboardCheck size={19} />
            Mark attendance
            <ArrowRight size={18} />
          </a>
        </div>
        <div className="att-welcome-date">
          <CalendarDays size={26} />
          <label htmlFor="today-date">Viewing attendance for</label>
          <input
            id="today-date"
            type="date"
            value={date}
            min={meta.start_date}
            max={meta.today}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
          <span>Dates follow Pakistan time</span>
        </div>
      </section>
      <div className="att-metrics">
        {[
          {
            label: "People marked",
            value: s.marked,
            detail: `of ${number(s.listed)} names listed`,
            icon: Users,
            tone: "sent",
          },
          {
            label: "Present",
            value: s.present,
            detail: "Marked Present",
            icon: CheckCircle2,
            tone: "verified",
          },
          { label: "Absent", value: s.absent, detail: "Marked Absent", icon: X, tone: "problem" },
          {
            label: "Attendance sent",
            value: s.submitted,
            detail: `of ${number(s.institutions)} institutions`,
            icon: Send,
            tone: "pending",
          },
        ].map((card) => (
          <section className={`panel att-metric att-tone-${card.tone}`} key={card.label}>
            <card.icon />
            <span>{card.label}</span>
            <strong className="num">{number(card.value)}</strong>
            <p>{card.detail}</p>
          </section>
        ))}
      </div>
      <section className="panel att-section">
        <div className="att-section-title">
          <div>
            <p className="page-eyebrow">Daily progress</p>
            <h2>
              {number(s.marked)} people marked · {number(Math.max(0, s.listed - s.marked))} still
              unmarked
            </h2>
          </div>
          <a className="live-text-link" href={attendanceLink("history", institution, date)}>
            View daily records
            <ArrowRight size={16} />
          </a>
        </div>
        <progress
          value={s.marked}
          max={Math.max(1, s.listed)}
          aria-label="People with attendance marked"
        />
        <Totals day={s} />
        <div className="att-note">
          Unmarked does not mean absent. Late, leave, half day, on duty and holiday are shown
          separately.
        </div>
      </section>
      <div className="att-steps">
        {[
          {
            n: "1",
            title: "Check the names",
            text:
              ownKind === "hospital"
                ? "Add your real staff names once. Doctors, nurses, paramedics, administration and support are listed separately."
                : ownKind === "school"
                  ? "Add your real staff and student names once. Students are grouped by class."
                  : "Add real staff and student names once. School students are grouped by class.",
            view: "names",
            icon: UserPlus,
          },
          {
            n: "2",
            title: "Mark each person",
            text: "Choose Present, Absent or another status. Save and check your choices.",
            view: "attendance",
            icon: ClipboardCheck,
          },
          {
            n: "3",
            title: "Send when complete",
            text: "When everyone is marked, send the day’s attendance for checking.",
            view: "history",
            icon: Send,
          },
        ].map((step) => (
          <a
            className="panel att-step"
            key={step.n}
            href={attendanceLink(step.view, institution, date)}
          >
            <span className="att-step-number">{step.n}</span>
            <step.icon />
            <h2>{step.title}</h2>
            <p>{step.text}</p>
            <span className="live-text-link">
              Open
              <ArrowRight size={16} />
            </span>
          </a>
        ))}
      </div>
      {(s.pending_changes > 0 || s.pending_review > 0) && (
        <section className="att-notice">
          <ShieldCheck />
          <div>
            <strong>
              {number(s.pending_review)} daily records and {number(s.pending_changes)} changes
              waiting for checking
            </strong>
            <p>
              <a href={attendanceLink("history", institution, date)}>Check daily records</a> ·{" "}
              <a href={attendanceLink("changes", institution)}>View change requests</a>
            </p>
          </div>
        </section>
      )}
      <section className="panel att-reference">
        <BookOpen />
        <div>
          <h2>District information and services</h2>
          <p>
            Your original school, hospital and staff registers are kept separately. Their totals are
            reference figures, not today’s attendance.
          </p>
          <p>
            {number(s.ready_institutions)} of {number(s.institutions)} institutions have names ready
            for attendance.
          </p>
        </div>
        <a className="auth-secondary" href="/?view=overview">
          Open management dashboard
          <ArrowRight size={17} />
        </a>
      </section>
    </div>
  );
}
export function InstitutionPicker({
  principal,
  onSelect,
  onlyKind,
}: {
  principal: AccessContext;
  onSelect: (id: string) => void;
  onlyKind?: "school" | "hospital" | undefined;
}) {
  const [chosenKind, setKind] = useState<"school" | "hospital">("school");
  const kind = onlyKind ?? chosenKind;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["workspace", principal.user_id, "pick", kind, search, page],
    queryFn: async () => {
      const r = await fetch(
        "/api/workspace/institutions?" + new URLSearchParams({ kind, search, page: String(page) }),
      );
      if (!r.ok) throw new Error("Could not load institutions. Please try again.");
      return pageSchema(institutionSchema).parse(await r.json());
    },
    retry: 1,
  });
  return (
    <div className="att-picker">
      <div className="att-filter-row">
        <div className="att-tabs" aria-label="Institution type">
          {(onlyKind ? [onlyKind] : (["school", "hospital"] as const)).map((k) => (
            <button
              key={k}
              className={kind === k ? "is-active" : ""}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setPage(1);
              }}
            >
              {k === "school" ? "Schools" : "Health facilities"}
            </button>
          ))}
        </div>
        <label className="att-search">
          <Search size={19} />
          <input
            aria-label="Find institution"
            placeholder="Type a name or school code"
            value={search}
            maxLength={100}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : (
        <>
          <div className="att-pick-grid">
            {q.data.rows.map((row) => (
              <button className="att-pick" key={row.id} onClick={() => onSelect(row.id)}>
                <strong>{row.name}</strong>
                <span>
                  {[row.code, row.tehsil, row.section].filter(Boolean).join(" · ") ||
                    "Details not recorded"}
                </span>
                <span className="live-text-link">
                  Choose institution
                  <ArrowRight size={16} />
                </span>
              </button>
            ))}
          </div>
          {!q.data.rows.length && (
            <Empty title="No matching institutions">
              Try another name. You can choose only institutions assigned to your account.
            </Empty>
          )}
          <Pages total={q.data.total} page={page} onChange={setPage} />
        </>
      )}
    </div>
  );
}
function Roster({
  principal,
  institution,
  date,
  mode,
  onDirty,
  initialType,
}: {
  principal: AccessContext;
  institution: string;
  date: string;
  mode: "names" | "mark";
  onDirty: (v: boolean) => void;
  initialType: "staff" | "student";
}) {
  const [type, setType] = useState<"staff" | "student">(initialType);
  const [classGroup, setClass] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Record<string, c.AttendanceValue>>({});
  const [confirm, setConfirm] = useState<"save" | "send" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showNames, setShowNames] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const [action, setAction] = useState<{
    endpoint: string;
    input: Record<string, unknown>;
    title: string;
  } | null>(null);
  const qc = useQueryClient();
  const dirty = Object.keys(draft).length > 0;
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  const q = useQuery({
    queryKey: [
      "attendance",
      principal.user_id,
      "roster",
      institution,
      date,
      type,
      classGroup,
      search,
      page,
      mode,
    ],
    queryFn: async () =>
      c.rosterSchema.parse(
        await attendanceApi(
          "roster?" +
            new URLSearchParams({
              institution,
              date,
              type,
              page: String(page),
              search,
              ...(classGroup ? { class: classGroup } : {}),
              ...(mode === "names" ? { inactive: "true" } : {}),
            }),
        ),
      ),
    refetchInterval: dirty ? false : 30000,
    retry: 1,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["attendance", principal.user_id] });
  };
  const change = (p: c.AttendancePerson, value: c.AttendanceValue) => {
    setSuccess("");
    setDraft((prev) => {
      const next = { ...prev };
      if (p.status && !p.deleted && JSON.stringify(value) === JSON.stringify(valueOf(p)))
        delete next[p.id];
      else next[p.id] = value;
      return next;
    });
  };
  const clear = () => {
    setDraft({});
    onDirty(false);
  };
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failure error={q.error} retry={() => void q.refetch()} />;
  const r = q.data;
  const rows = r.rows.filter((p) => draft[p.id]);
  const correction = rows.some((p) => p.version > 0);
  const pendingCorrection = correction && !!r.day?.last_submitted_at && !r.can_correct;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (confirm === "save") {
        const input = c.saveSchema.parse({
          institution_id: institution,
          attendance_date: date,
          request_id: crypto.randomUUID(),
          reason: correction ? reason : "Initial attendance entry",
          correction_confirmed: correction,
          rows: rows.map((p) => ({ ...draft[p.id], person_id: p.id, expected_version: p.version })),
        });
        const result = z
          .object({ saved: z.number(), requests: z.number() })
          .parse(await attendanceApi("save", input));
        clear();
        setSuccess(
          result.requests
            ? `${result.requests} change request(s) sent for checking. The saved attendance stays unchanged until approval.`
            : `Saved attendance for ${result.saved} ${result.saved === 1 ? "person" : "people"}. ${r.day?.state === "submitted" ? "" : "Send the day when everyone is marked."}`,
        );
      } else {
        if (!r.day) throw new Error("Save attendance first.");
        await attendanceApi("send", {
          institution_id: institution,
          attendance_date: date,
          expected_updated_at: r.day.updated_at,
          reason: "Confirmed complete daily attendance",
          request_id: crypto.randomUUID(),
        });
        setSuccess("Attendance sent. Your office and the DC can now check the complete day.");
      }
      setConfirm(null);
      setReason("");
      await refresh();
    } catch (e) {
      setError(
        e instanceof z.ZodError
          ? "Check the selected statuses, times and correction reason."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="att-stack">
      <section className="panel att-roster-header">
        <div>
          <p className="page-eyebrow">
            {mode === "names" ? "Names for attendance" : "Daily attendance"}
          </p>
          <h2>{r.institution_name}</h2>
          <p>
            {number(r.counts.staff)} staff
            {r.kind === "school" ? ` · ${number(r.counts.students)} students` : ""} listed for this
            day
          </p>
        </div>
        <div className="att-header-actions">
          <DayBadge day={r.day} />
          <a className="auth-secondary" href={attendanceLink("history", institution, date)}>
            <History size={17} />
            Daily records
          </a>
          <a
            className="auth-secondary"
            href={attendanceLink(mode === "names" ? "attendance" : "names", institution, date)}
          >
            {mode === "names" ? <ClipboardCheck size={17} /> : <Users size={17} />}{" "}
            {mode === "names" ? "Mark attendance" : "Manage names"}
          </a>
          {r.can_manage_names && (
            <button className="auth-secondary" disabled={dirty} onClick={() => setShowNames(true)}>
              <UserPlus size={18} />
              Add names
            </button>
          )}
        </div>
      </section>
      {success && (
        <div className="att-notice att-success" role="status">
          <CheckCircle2 />
          <p>{success}</p>
        </div>
      )}
      {error && !confirm && (
        <div className="att-notice att-error" role="alert">
          {error}
        </div>
      )}
      {mode === "names" && (
        <div className="att-note">
          <BookOpen size={20} />
          <span>
            Names are added once and reused every day. This list does not change the old uploaded
            register. Remove a person from future days only when they have actually left.
          </span>
        </div>
      )}
      <section className="panel att-roster">
        <div className="att-roster-toolbar">
          <div className="att-tabs" aria-label="People to display">
            <button
              className={type === "staff" ? "is-active" : ""}
              aria-pressed={type === "staff"}
              disabled={dirty}
              onClick={() => {
                setType("staff");
                setClass("");
                setPage(1);
              }}
            >
              Staff ({r.counts.staff})
            </button>
            {r.kind === "school" && (
              <button
                className={type === "student" ? "is-active" : ""}
                aria-pressed={type === "student"}
                disabled={dirty}
                onClick={() => {
                  setType("student");
                  setPage(1);
                }}
              >
                Students ({r.counts.students})
              </button>
            )}
          </div>
          <div className="att-filter-row">
            {type === "student" && (
              <label className="att-field">
                Class
                <select
                  value={classGroup}
                  disabled={dirty}
                  onChange={(e) => {
                    setClass(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All classes</option>
                  {r.classes.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="att-search">
              <Search size={19} />
              <input
                aria-label="Find a person"
                placeholder="Find a name or ID"
                value={search}
                maxLength={100}
                disabled={dirty}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>
        </div>
        {r.rows.length > 0 && mode === "mark" && (
          <div className="att-bulk">
            <p>
              <strong>Choose a status for every person.</strong> Nothing is saved until you review
              and save.
            </p>
            {r.can_record && (
              <button
                className="auth-secondary"
                disabled={
                  busy ||
                  !r.rows.some((p) => !p.status && !draft[p.id] && !p.deleted && !p.pending_change)
                }
                onClick={() =>
                  r.rows
                    .filter((p) => !p.status && !draft[p.id] && !p.deleted && !p.pending_change)
                    .forEach((p) =>
                      change(p, {
                        status: "present",
                        check_in: null,
                        check_out: null,
                        leaves_next_day: false,
                        remarks: "",
                      }),
                    )
                }
              >
                <Check size={18} />
                Mark unmarked people on this page Present
              </button>
            )}
          </div>
        )}
        {!r.rows.length ? (
          <Empty
            title={
              search || classGroup
                ? "No matching names"
                : type === "student"
                  ? "Add your students once"
                  : "Add your staff names once"
            }
          >
            <p>
              {search || classGroup
                ? "Try another name or class."
                : "Enter real names before starting daily attendance. The uploaded totals are kept separately."}
            </p>
            {r.can_manage_names && (
              <button className="auth-primary" onClick={() => setShowNames(true)}>
                <UserPlus size={18} />
                Add {type === "student" ? "student" : "staff"} names
              </button>
            )}
          </Empty>
        ) : (
          <div className="att-person-list">
            {r.rows.map((p) => (
              <article key={p.id} className={`att-person ${draft[p.id] ? "has-change" : ""}`}>
                <div className="att-person-heading">
                  <div>
                    <h3>{p.name}</h3>
                    <p>
                      {[p.class_group, p.designation, p.identifier ? `ID ${p.identifier}` : null]
                        .filter(Boolean)
                        .join(" · ") ||
                        labels[p.category as keyof typeof labels] ||
                        "Staff"}
                    </p>
                    <small>
                      {p.origin === "uploaded"
                        ? "Name from uploaded staff register"
                        : "Name added for attendance"}
                      {p.inactive_from ? ` · Leaves list from ${p.inactive_from}` : ""}
                    </small>
                  </div>
                  {p.deleted ? (
                    <span className="att-status att-absent">Removed · kept in history</span>
                  ) : (
                    <AttendanceBadge status={draft[p.id]?.status ?? p.status} />
                  )}
                </div>
                {mode === "mark" && !p.deleted && (
                  <MarkControls
                    person={p}
                    value={draft[p.id] ?? (p.status ? valueOf(p) : null)}
                    disabled={!r.can_record || p.pending_change || busy}
                    onChange={(v) => change(p, v)}
                  />
                )}
                {p.pending_change && (
                  <p className="att-note">
                    A change is waiting for office approval. The saved status is still shown above.
                  </p>
                )}
                <div className="att-person-footer">
                  <span>
                    {draft[p.id]
                      ? "Unsaved choice"
                      : p.saved_at
                        ? `Saved ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }).format(new Date(p.saved_at))} PKT`
                        : "No attendance saved"}
                  </span>
                  <div>
                    {p.mark_id && (
                      <button className="live-text-link" onClick={() => setHistory(p.mark_id)}>
                        <History size={16} />
                        History
                      </button>
                    )}
                    {mode === "names" && r.can_manage_names && !p.inactive_from && (
                      <button
                        className="live-text-link"
                        disabled={dirty}
                        onClick={() =>
                          setAction({
                            endpoint: "archive",
                            input: { person_id: p.id },
                            title: `Remove ${p.name} from future days`,
                          })
                        }
                      >
                        Person has left
                      </button>
                    )}
                    {mode === "mark" &&
                      p.mark_id &&
                      ((p.deleted && r.can_restore) || (!p.deleted && r.can_remove)) && (
                        <button
                          className="live-text-link"
                          disabled={dirty}
                          onClick={() =>
                            setAction({
                              endpoint: "remove-restore",
                              input: {
                                mark_id: p.mark_id,
                                expected_version: p.version,
                                action: p.deleted ? "restore" : "remove",
                              },
                              title: `${p.deleted ? "Restore" : "Remove"} attendance for ${p.name}`,
                            })
                          }
                        >
                          {p.deleted ? "Restore entry" : "Remove entry"}
                        </button>
                      )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        <Pages page={page} total={r.total} disabled={dirty || busy} onChange={setPage} />
      </section>
      {mode === "mark" && (
        <section className="panel att-savebar">
          <div>
            <strong>
              {dirty
                ? `${rows.length} unsaved choice(s)`
                : `${r.day?.marked ?? 0} of ${r.counts.staff + r.counts.students} people marked`}
            </strong>
            <p>
              {dirty
                ? "Review and save this page before moving on."
                : r.day?.state === "submitted"
                  ? "Attendance sent. Saved changes require a reason."
                  : "Save each page. Send attendance after everyone is marked."}
            </p>
          </div>
          <div>
            {dirty ? (
              <>
                <button className="auth-secondary" onClick={clear} disabled={busy}>
                  <Undo2 size={17} />
                  Undo unsaved choices
                </button>
                <button
                  className="auth-primary"
                  onClick={() => {
                    for (const person of rows) {
                      const value = draft[person.id];
                      const issue = value && attendanceValueIssue(value);
                      if (issue) {
                        setError(`${person.name}: ${issue}`);
                        return;
                      }
                    }
                    setError("");
                    setConfirm("save");
                  }}
                >
                  Review & save
                  <ArrowRight size={17} />
                </button>
              </>
            ) : r.can_record ? (
              <button
                className="auth-primary"
                disabled={
                  !r.day ||
                  !r.day.total ||
                  r.day.marked !== r.day.total ||
                  r.day.state === "submitted" ||
                  r.pending_changes > 0
                }
                onClick={() => {
                  setError("");
                  setConfirm("send");
                }}
              >
                <Send size={17} />
                {r.day?.state === "submitted" ? "Attendance sent" : "Send attendance"}
              </button>
            ) : null}
          </div>
        </section>
      )}
      {r.pending_changes > 0 && (
        <a className="att-note" href={attendanceLink("changes", institution)}>
          {r.pending_changes} change request(s) waiting for checking
          <ArrowRight size={17} />
        </a>
      )}
      <Dialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!busy && !v) {
            setConfirm(null);
            setError("");
          }
        }}
      >
        <DialogContent className="att-dialog">
          <DialogTitle>
            {confirm === "save" ? "Check before saving" : "Send the day’s attendance?"}
          </DialogTitle>
          <DialogDescription>
            {confirm === "save"
              ? pendingCorrection
                ? "Your changes will go to your office for approval."
                : `You are saving ${rows.length} ${rows.length === 1 ? "person" : "people"} for ${formatAttendanceDate(date)}.`
              : `${r.institution_name} · ${formatAttendanceDate(date)}. All ${r.day?.total ?? 0} people have been marked.`}
          </DialogDescription>
          {confirm === "save" ? (
            <div className="att-review-list">
              {rows.map((p) => (
                <div key={p.id}>
                  <strong>{p.name}</strong>
                  <span>
                    {p.status ? c.statusLabels[p.status] + " → " : ""}
                    <AttendanceBadge status={draft[p.id]?.status ?? null} />
                  </span>
                  <small>
                    {[
                      draft[p.id]?.check_in ? `Arrival ${draft[p.id]?.check_in}` : null,
                      draft[p.id]?.check_out
                        ? `Leaving ${draft[p.id]?.check_out}${draft[p.id]?.leaves_next_day ? " next day" : ""}`
                        : null,
                      draft[p.id]?.remarks,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
              ))}
            </div>
          ) : r.day ? (
            <Totals day={r.day} />
          ) : null}
          {confirm === "save" && correction && (
            <label className="att-field">
              Why are you changing saved attendance?
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                minLength={8}
                maxLength={500}
                placeholder="Explain what was checked and why it changed"
                required
              />
            </label>
          )}
          {error && (
            <p role="alert" className="att-error">
              {error}
            </p>
          )}
          <div className="att-dialog-actions">
            <button className="auth-secondary" disabled={busy} onClick={() => setConfirm(null)}>
              Go back
            </button>
            <button
              className="auth-primary"
              disabled={busy || (confirm === "save" && correction && reason.trim().length < 8)}
              onClick={() => void save()}
            >
              {busy
                ? "Saving…"
                : confirm === "send"
                  ? "Confirm & send"
                  : pendingCorrection
                    ? "Send change request"
                    : "Confirm & save"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {showNames && (
        <AddNames
          kind={r.kind}
          institution={institution}
          type={type}
          onClose={() => setShowNames(false)}
          onSaved={() => {
            setShowNames(false);
            setSuccess("Names added. You can now mark their attendance.");
            void refresh();
          }}
        />
      )}
      {history && (
        <MarkHistory principal={principal} mark={history} onClose={() => setHistory(null)} />
      )}
      {action && (
        <ReasonAction
          {...action}
          onClose={() => setAction(null)}
          onSaved={() => {
            setAction(null);
            setSuccess("Saved. Earlier records remain available.");
            void refresh();
          }}
        />
      )}
    </div>
  );
}
const valueOf = (p: c.AttendancePerson): c.AttendanceValue => ({
  status: p.status!,
  check_in: p.check_in,
  check_out: p.check_out,
  leaves_next_day: p.leaves_next_day,
  remarks: p.remarks,
});
function MarkControls({
  person,
  value,
  disabled,
  onChange,
}: {
  person: c.AttendancePerson;
  value: c.AttendanceValue | null;
  disabled: boolean;
  onChange: (v: c.AttendanceValue) => void;
}) {
  const setStatus = (status: c.AttendanceValue["status"]) => {
    const nonworking = ["absent", "leave", "holiday"].includes(status);
    onChange({
      status,
      check_in: nonworking ? null : (value?.check_in ?? null),
      check_out: nonworking ? null : (value?.check_out ?? null),
      leaves_next_day: nonworking ? false : (value?.leaves_next_day ?? false),
      remarks: value?.remarks ?? "",
    });
  };
  return (
    <div className="att-mark-controls">
      <div className="att-status-buttons">
        {(["present", "absent"] as const).map((status) => {
          const Icon = icons[status];
          return (
            <button
              type="button"
              key={status}
              disabled={disabled}
              className={`att-choice att-${status} ${value?.status === status ? "is-selected" : ""}`}
              aria-label={`${person.name}: ${c.statusLabels[status]}`}
              aria-pressed={value?.status === status}
              onClick={() => setStatus(status)}
            >
              <Icon size={20} />
              {c.statusLabels[status]}
            </button>
          );
        })}
        <label className="att-more">
          <span>Other status</span>
          <select
            disabled={disabled}
            value={
              value && value.status !== "present" && value.status !== "absent" ? value.status : ""
            }
            aria-label={`${person.name}: other status`}
            onChange={(e) => {
              if (e.target.value) setStatus(e.target.value as c.AttendanceValue["status"]);
            }}
          >
            <option value="" disabled>
              Choose…
            </option>
            {c.attendanceStatuses
              .filter((s) => s !== "present" && s !== "absent")
              .map((status) => (
                <option key={status} value={status}>
                  {c.statusLabels[status]}
                </option>
              ))}
          </select>
        </label>
      </div>
      {value && (
        <details className="att-manual">
          <summary>Times or note (optional)</summary>
          <div className="att-time-fields">
            {!["absent", "leave", "holiday"].includes(value.status) && (
              <>
                <label className="att-field">
                  Arrival time
                  <input
                    type="time"
                    aria-label={`${person.name}: arrival time`}
                    disabled={disabled}
                    value={value.check_in ?? ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        check_in: e.target.value || null,
                        leaves_next_day: e.target.value ? value.leaves_next_day : false,
                      })
                    }
                  />
                </label>
                <label className="att-field">
                  Leaving time
                  <input
                    type="time"
                    aria-label={`${person.name}: leaving time`}
                    disabled={disabled}
                    value={value.check_out ?? ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        check_out: e.target.value || null,
                        leaves_next_day: e.target.value ? value.leaves_next_day : false,
                      })
                    }
                  />
                </label>
                <label className="att-checkbox">
                  <input
                    type="checkbox"
                    disabled={disabled || !value.check_in || !value.check_out}
                    checked={value.leaves_next_day}
                    onChange={(e) => onChange({ ...value, leaves_next_day: e.target.checked })}
                  />
                  Leaving on the next day
                </label>
              </>
            )}
            <label className="att-field att-note-field">
              Note
              <input
                aria-label={`${person.name}: note`}
                disabled={disabled}
                value={value.remarks}
                maxLength={500}
                onChange={(e) => onChange({ ...value, remarks: e.target.value })}
              />
            </label>
          </div>
          <p>Enter actual times only if known. The system saves a separate recording time.</p>
        </details>
      )}
    </div>
  );
}
function AddNames({
  kind,
  institution,
  type,
  onClose,
  onSaved,
}: {
  kind: "school" | "hospital";
  institution: string;
  type: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [category, setCategory] = useState(
    kind === "school" ? (type === "student" ? "student" : "teacher") : "health_staff",
  );
  const [names, setNames] = useState("");
  const [classGroup, setClass] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [designation, setDesignation] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const people = names
    .split(/\r?\n/)
    .map((n) => n.trim())
    .filter(Boolean);
  const valid =
    people.length > 0 &&
    people.length <= 100 &&
    people.every((n) => n.length <= 200) &&
    (category !== "student" || classGroup.trim().length > 0);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await attendanceApi(
        "names",
        c.namesSchema.parse({
          institution_id: institution,
          category,
          class_group: category === "student" ? classGroup.trim() : null,
          designation: designation.trim() || null,
          people: people.map((name) => ({
            name,
            identifier: people.length === 1 ? identifier.trim() || null : null,
          })),
          reason: "Add verified attendance names",
          request_id: crypto.randomUUID(),
        }),
      );
      onSaved();
    } catch (e) {
      setError(
        e instanceof z.ZodError ? "Please check the names and class." : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="att-dialog">
        <DialogTitle>{review ? "Check these names" : "Add names once"}</DialogTitle>
        <DialogDescription>
          {review
            ? `${people.length} real people will be added to the daily attendance list.`
            : "Use real names. These names will be available every day without entering them again."}
        </DialogDescription>
        {review ? (
          <>
            <p>
              {labels[category as keyof typeof labels]}
              {classGroup ? " · " + classGroup : ""}
              {designation ? " · " + designation : ""}
            </p>
            <ol className="att-name-preview">
              {people.map((name, i) => (
                <li key={i}>
                  {name}
                  {people.length === 1 && identifier ? ` · ID ${identifier}` : ""}
                </li>
              ))}
            </ol>
            <p className="att-note">
              These names become available from today. Old uploaded records remain unchanged.
            </p>
          </>
        ) : (
          <div className="att-stack">
            <label className="att-field">
              Who are you adding?
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setClass("");
                }}
              >
                {Object.entries(labels)
                  .filter(([key]) =>
                    kind === "school"
                      ? ["student", "teacher", "school_support"].includes(key)
                      : !["student", "teacher", "school_support"].includes(key),
                  )
                  .map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            {category === "student" ? (
              <label className="att-field">
                Class / section (required)
                <input
                  value={classGroup}
                  maxLength={80}
                  onChange={(e) => setClass(e.target.value)}
                  placeholder="For example: Class 3 – A"
                  required
                />
              </label>
            ) : (
              <label className="att-field">
                Job title (optional)
                <input
                  value={designation}
                  maxLength={200}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="For example: Teacher or Nurse"
                />
              </label>
            )}
            <label className="att-field">
              Full names — one name on each line
              <textarea
                rows={6}
                value={names}
                onChange={(e) => setNames(e.target.value)}
                maxLength={20100}
                placeholder={"Enter the first full name\nEnter the next full name"}
                required
              />
            </label>
            <span>{people.length} names · Up to 100 at a time</span>
            {people.length === 1 && (
              <label className="att-field">
                {category === "student" ? "Roll number" : "Staff ID"} (optional)
                <input
                  value={identifier}
                  maxLength={80}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        <div className="att-dialog-actions">
          <button
            className="auth-secondary"
            disabled={busy}
            onClick={() => (review ? setReview(false) : onClose())}
          >
            {review ? "Edit names" : "Cancel"}
          </button>
          <button
            className="auth-primary"
            disabled={busy || !valid}
            onClick={() => (review ? void save() : setReview(true))}
          >
            {busy ? "Adding…" : review ? "Confirm & add names" : "Review names"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
function ReasonAction({
  endpoint,
  input,
  title,
  onClose,
  onSaved,
}: {
  endpoint: string;
  input: Record<string, unknown>;
  title: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="att-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {endpoint === "archive"
            ? "The person stays in today’s list and all earlier records. They will leave the list from tomorrow."
            : "Your action and reason are saved in the history. Check this information carefully."}
        </DialogDescription>
        <label className="att-field">
          Reason (required)
          <textarea
            value={reason}
            minLength={8}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain what you checked and why"
            required
          />
        </label>
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        <div className="att-dialog-actions">
          <button className="auth-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="auth-primary"
            disabled={busy || reason.trim().length < 8}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await attendanceApi(endpoint, {
                  ...input,
                  reason,
                  request_id: crypto.randomUUID(),
                });
                onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Confirm"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
function MarkHistory({
  principal,
  mark,
  onClose,
}: {
  principal: AccessContext;
  mark: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["attendance", principal.user_id, "history", mark, page],
    queryFn: async () =>
      c.historySchema.parse(await attendanceApi(`history?mark=${mark}&page=${page}`)),
    retry: 1,
  });
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="att-dialog">
        <DialogTitle>Attendance history</DialogTitle>
        <DialogDescription>
          Every saved change includes who made it, when and why. Times below are Pakistan time.
        </DialogDescription>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <Failure error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            <h3>{q.data.person_name}</h3>
            <div className="att-review-list">
              {q.data.rows.map((row) => (
                <div key={row.version}>
                  <strong>
                    Version {row.version} · {row.action.replaceAll("_", " ")}
                  </strong>
                  <p>
                    {row.before_value?.["status"]
                      ? `${c.statusLabels[row.before_value["status"] as c.AttendanceValue["status"]]} → `
                      : ""}
                    {c.statusLabels[row.after_value["status"] as c.AttendanceValue["status"]]}
                    {row.after_value["deleted_at"] ? " · Removed entry" : ""}
                  </p>
                  <p>{row.reason}</p>
                  <small>
                    {row.actor_name} ·{" "}
                    {new Intl.DateTimeFormat("en-GB", {
                      timeZone: "Asia/Karachi",
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(row.recorded_at))}{" "}
                    PKT
                  </small>
                  <small>
                    Arrival: {String(row.after_value["check_in"] ?? "Not entered")} · Leaving:{" "}
                    {String(row.after_value["check_out"] ?? "Not entered")}
                    {row.after_value["leaves_next_day"] ? " (next day)" : ""}
                  </small>
                  {typeof row.after_value["remarks"] === "string" && row.after_value["remarks"] && (
                    <p>{row.after_value["remarks"]}</p>
                  )}
                </div>
              ))}
            </div>
            <Pages page={page} total={q.data.total} onChange={setPage} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
function AttendanceHistory({
  principal,
  meta,
  date,
  institution: initialInstitution,
  reviewOnly = false,
}: {
  principal: AccessContext;
  meta: z.infer<typeof c.metaSchema>;
  date: string;
  institution?: string | undefined;
  reviewOnly?: boolean;
}) {
  const [institution, setInstitution] = useState(initialInstitution);
  const [choosing, setChoosing] = useState(false);
  const own = principal.memberships.some(
    (m) => m.tenant_kind === "school" || m.tenant_kind === "hospital",
  );
  const [from, setFrom] = useState(reviewOnly ? reviewRangeStart(date, meta.start_date) : date);
  const [to, setTo] = useState(date);
  const [page, setPage] = useState(1);
  const [review, setReview] = useState<{
    day: c.AttendanceDay;
    decision: "verified" | "rejected";
  } | null>(null);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["attendance", principal.user_id, "days", from, to, institution, page, reviewOnly],
    queryFn: async () =>
      pageSchema(c.daySchema).parse(
        await attendanceApi(
          "days?" +
            new URLSearchParams({
              from,
              to,
              page: String(page),
              ...(institution ? { institution } : {}),
              ...(reviewOnly ? { review: "true" } : {}),
            }),
        ),
      ),
    refetchInterval: 30000,
    retry: 1,
  });
  return (
    <div className="att-stack">
      <section className="panel att-section">
        <div className="att-section-title">
          <div>
            <h2>{reviewOnly ? "Attendance waiting for checking" : "Daily attendance records"}</h2>
            <p>
              {reviewOnly
                ? "Only submitted records still waiting for checking appear here."
                : "Open a record to see each person. Saved work is visible even before it is sent."}
            </p>
          </div>
          <a className="auth-secondary" href={attendanceLink("attendance", institution)}>
            <ClipboardCheck size={18} />
            Mark attendance
          </a>
        </div>
        <div className="att-filter-row">
          <label className="att-field">
            From
            <input
              type="date"
              min={meta.start_date}
              max={to}
              value={from}
              onChange={(e) => {
                if (e.target.value) {
                  setFrom(e.target.value);
                  setPage(1);
                }
              }}
            />
          </label>
          <label className="att-field">
            To
            <input
              type="date"
              min={from}
              max={meta.today}
              value={to}
              onChange={(e) => {
                if (e.target.value) {
                  setTo(e.target.value);
                  setPage(1);
                }
              }}
            />
          </label>
          <p>Choose up to 3 months at a time.</p>
          {!own && (
            <>
              <button className="auth-secondary" onClick={() => setChoosing((v) => !v)}>
                <Search size={17} />
                {choosing ? "Close institution search" : "Choose institution"}
              </button>
              {institution && (
                <button
                  className="auth-secondary"
                  onClick={() => {
                    setInstitution(undefined);
                    setPage(1);
                  }}
                >
                  Show all my institutions
                </button>
              )}
            </>
          )}
        </div>
        {choosing && (
          <InstitutionPicker
            principal={principal}
            onSelect={(id) => {
              setInstitution(id);
              setPage(1);
              setChoosing(false);
            }}
          />
        )}
      </section>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : (
        <>
          <div className="att-day-list">
            {q.data.rows.map((d) => (
              <section className="panel att-section" key={d.id}>
                <div className="att-section-title">
                  <div>
                    <p className="page-eyebrow">
                      {formatAttendanceDate(d.attendance_date)} ·{" "}
                      {d.kind === "school" ? "School" : "Health facility"}
                    </p>
                    <h2>{d.institution_name}</h2>
                    <p>
                      {d.marked} of {d.total} people marked
                    </p>
                  </div>
                  <DayBadge day={d} />
                </div>
                <Totals day={d} />
                <div className="att-filter-row">
                  <a
                    className="auth-secondary"
                    href={attendanceLink("attendance", d.institution_id, d.attendance_date)}
                  >
                    Open names & attendance
                    <ArrowRight size={16} />
                  </a>
                  {d.can_review && d.state === "submitted" && (
                    <>
                      <button
                        className="auth-primary"
                        onClick={() => setReview({ day: d, decision: "verified" })}
                      >
                        <ShieldCheck size={17} />
                        Mark checked
                      </button>
                      <button
                        className="auth-secondary"
                        onClick={() => setReview({ day: d, decision: "rejected" })}
                      >
                        Needs correction
                      </button>
                    </>
                  )}
                </div>
              </section>
            ))}
          </div>
          {!q.data.rows.length && (
            <section className="panel">
              <Empty
                title={
                  reviewOnly
                    ? "No attendance waiting for checking"
                    : "No attendance saved for these dates"
                }
              >
                <p>
                  {reviewOnly
                    ? "Submitted attendance will appear here when it needs checking."
                    : "Daily records will appear here as soon as attendance is saved."}
                </p>
                <a className="auth-primary" href={attendanceLink("attendance", institution)}>
                  Mark attendance
                  <ArrowRight size={17} />
                </a>
              </Empty>
            </section>
          )}
          <Pages total={q.data.total} page={page} onChange={setPage} />
        </>
      )}
      {review && (
        <ReasonAction
          endpoint="review"
          input={{
            day_id: review.day.id,
            decision: review.decision,
            expected_updated_at: review.day.updated_at,
          }}
          title={
            review.decision === "verified"
              ? "Confirm this attendance was checked"
              : "Explain what needs correction"
          }
          onClose={() => setReview(null)}
          onSaved={() => {
            setReview(null);
            void qc.invalidateQueries({ queryKey: ["attendance", principal.user_id] });
          }}
        />
      )}
    </div>
  );
}
function Changes({
  principal,
  institution,
}: {
  principal: AccessContext;
  institution?: string | undefined;
}) {
  const [state, setState] = useState("pending");
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ id: string; value: string } | null>(null);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["attendance", principal.user_id, "changes", state, page, institution],
    queryFn: async () =>
      pageSchema(c.changeSchema).parse(
        await attendanceApi(
          "changes?" +
            new URLSearchParams({
              state,
              page: String(page),
              ...(institution ? { institution } : {}),
            }),
        ),
      ),
    refetchInterval: 30000,
    retry: 1,
  });
  return (
    <div className="att-stack">
      <section className="panel att-section">
        <h2>Changes to sent attendance</h2>
        <p>
          The original saved attendance stays unchanged until an authorized officer approves the
          request.
        </p>
        <div className="att-tabs" aria-label="Change request status">
          {["pending", "approved", "rejected"].map((s) => (
            <button
              key={s}
              className={state === s ? "is-active" : ""}
              aria-pressed={state === s}
              onClick={() => {
                setState(s);
                setPage(1);
              }}
            >
              {s === "pending"
                ? "Waiting for checking"
                : s === "approved"
                  ? "Approved"
                  : "Not approved"}
            </button>
          ))}
        </div>
      </section>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : (
        <>
          {q.data.rows.map((r) => (
            <section className="panel att-section" key={r.id}>
              <p className="page-eyebrow">
                {r.institution_name} · {formatAttendanceDate(r.attendance_date)}
              </p>
              <h2>{r.person_name}</h2>
              <div className="att-change-values">
                {[
                  { title: "Saved attendance", value: r.before_value },
                  { title: "Requested change", value: r.proposed },
                ].map((v) => (
                  <div key={v.title}>
                    <p>{v.title}</p>
                    <AttendanceBadge status={v.value.status} />
                    <p>
                      Arrival: {v.value.check_in ?? "Not entered"} · Leaving:{" "}
                      {v.value.check_out ?? "Not entered"}
                      {v.value.leaves_next_day ? " (next day)" : ""}
                    </p>
                    {v.value.remarks && <p>{v.value.remarks}</p>}
                  </div>
                ))}
              </div>
              <p>
                <strong>Reason:</strong> {r.reason}
              </p>
              <p>Requested by {r.requested_by_name}</p>
              {r.decision_reason && (
                <p>
                  <strong>Decision:</strong> {r.decision_reason}
                </p>
              )}
              {r.can_decide && (
                <div className="att-filter-row">
                  <button
                    className="auth-primary"
                    onClick={() => setDecision({ id: r.id, value: "approved" })}
                  >
                    <Check size={17} />
                    Approve change
                  </button>
                  <button
                    className="auth-secondary"
                    onClick={() => setDecision({ id: r.id, value: "rejected" })}
                  >
                    <X size={17} />
                    Do not approve
                  </button>
                </div>
              )}
            </section>
          ))}
          {!q.data.rows.length && (
            <section className="panel">
              <Empty title="No change requests here">
                Requests for your institutions will appear here when someone asks to change sent
                attendance.
              </Empty>
            </section>
          )}
          <Pages total={q.data.total} page={page} onChange={setPage} />
        </>
      )}
      {decision && (
        <ReasonAction
          endpoint="decide"
          input={{ change_id: decision.id, decision: decision.value }}
          title={
            decision.value === "approved"
              ? "Approve this attendance change"
              : "Do not approve this change"
          }
          onClose={() => setDecision(null)}
          onSaved={() => {
            setDecision(null);
            void qc.invalidateQueries({ queryKey: ["attendance", principal.user_id] });
          }}
        />
      )}
    </div>
  );
}
