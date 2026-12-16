import { useEffect, useRef, useState, useMemo, lazy, Suspense, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  GraduationCap,
  HeartPulse,
  Users,
  Inbox,
  LayoutDashboard,
  ShieldCheck,
  Settings2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  Send,
  Search,
  MapPin,
  MapPinned,
  ClipboardCheck,
  MessageSquareWarning,
  Smartphone,
  History as HistoryIcon,
  IdCard,
  UserPlus,
  School,
  Tags,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/dcms/status";
import type { AccessContext } from "@/lib/auth/contracts";
import { canOpenAccountManagement } from "@/lib/admin/permissions";
import {
  summarySchema,
  institutionSchema,
  staffSchema,
  reportSchema,
  pageSchema,
  type Institution,
  type StaffMember,
  type IncomingReport,
  type WorkspaceView,
} from "@/lib/workspace/contracts";
import { AccountManagement } from "./account-management";
import { PageHeader } from "./page-header";
import { AttendanceWorkspace } from "./attendance";
import { DistrictDashboard } from "./district-dashboard";
import { ReferenceRegister } from "./reference-register";
import { ReferenceStaff } from "./reference-staff";
import { Students } from "./students";
import { sourceFieldLabel, sourceFieldValue } from "@/lib/workspace/source-fields";
import { DistrictOperations } from "./district-operations";
import { Complaints } from "./complaints";
import { EmployeeDirectory, DesignationManagement } from "./employees";
import { SchoolStudents } from "./school-students";
const FacilityMap = lazy(() => import("./facility-map"));
import { attendanceLink } from "@/lib/attendance/links";

async function api(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch("/api/workspace/" + path, {
    credentials: "same-origin",
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      data && typeof data.message === "string"
        ? data.message
        : "The workspace could not load. Please retry.",
    );
  return data;
}
const formatNumber = (n: number) => n.toLocaleString("en-GB");
const reportDate = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  }).format(new Date(value.length === 10 ? value + "T00:00:00+05:00" : value));
function useSearch(initial = "") {
  const [input, setInput] = useState(initial);
  const [search, setSearch] = useState(initial);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  return { input, setInput, search };
}
function Loading() {
  return (
    <div className="live-loading" role="status" aria-label="Loading workspace data">
      <span />
      <span />
      <span />
    </div>
  );
}
function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="live-empty" role="alert">
      <Inbox aria-hidden />
      <h3>We could not load this section</h3>
      <p>{message}</p>
      <button className="auth-secondary" type="button" onClick={retry}>
        <RefreshCw className="size-4" />
        Try again
      </button>
    </div>
  );
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="live-empty">
      <Inbox aria-hidden />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function Pages({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (p: number) => void;
}) {
  return (
    <div className="account-pagination">
      <span className="num">
        {formatNumber(total)} records · Page {page} of {Math.max(1, Math.ceil(total / 20))}
      </span>
      <div>
        <button
          className="auth-secondary"
          type="button"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <button
          className="auth-secondary"
          type="button"
          disabled={page * 20 >= total}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function OperationalWorkspace({
  principal,
  view,
  initialSearch = "",
  institution,
  day,
  recordTab,
}: {
  principal: AccessContext;
  view: WorkspaceView;
  initialSearch?: string;
  institution?: string | undefined;
  day?: string | undefined;
  recordTab?: string | undefined;
}) {
  const workspaceClient = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState<{ href?: string; form?: HTMLFormElement } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [mobile, setMobile] = useState(false);
  const district = principal.memberships.some((m) => m.tenant_kind === "district");
  const office = principal.memberships.some((m) => m.tenant_kind === "office");
  const own = principal.memberships.find(
    (m) => m.tenant_kind === "school" || m.tenant_kind === "hospital",
  );
  const [mapKind, setMapKind] = useState<"school" | "hospital">(
    own?.tenant_kind === "hospital" ? "hospital" : "school",
  );
  const [staffTab, setStaffTab] = useState(own?.tenant_kind === "school" ? "names" : "source");
  const summary = useQuery({
    queryKey: ["workspace", principal.user_id, "summary"],
    queryFn: async () => summarySchema.parse(await api("summary")),
    refetchInterval: 30000,
    retry: 1,
  });
  const navigation = [
    {
      id: "overview",
      label: district
        ? "District dashboard"
        : office
          ? "Office dashboard"
          : "Institution dashboard",
      icon: LayoutDashboard,
      group: "Management",
    },
    { id: "map", label: "Facilities & map", icon: MapPinned },
    { id: "records", label: "Uploaded information", icon: Building2, group: "District registers" },
    ...(district || office
      ? [
          { id: "schools", label: "Schools", icon: GraduationCap },
          { id: "health", label: "Health facilities", icon: HeartPulse },
        ]
      : [
          {
            id: own?.tenant_kind === "hospital" ? "health" : "schools",
            label: "My institution",
            icon: Building2,
          },
        ]),
    ...(district ? [{ id: "offices", label: "Administrative offices", icon: Building2 }] : []),
    { id: "staff", label: "Staff", icon: Users },
    { id: "employees", label: "Staff & employees", icon: UserPlus },
    ...(!own || own.tenant_kind === "school"
      ? [{ id: "classes", label: "Classes & students", icon: School }]
      : []),
    ...(principal.memberships.some((m) => m.permissions.includes("designations.manage"))
      ? [{ id: "designations", label: "Designations", icon: Tags }]
      : []),
    ...(!own || own.tenant_kind === "school"
      ? [{ id: "students", label: "Students", icon: GraduationCap }]
      : []),
    { id: "reports", label: "Earlier totals", icon: HistoryIcon },
    { id: "inbox", label: "Reports inbox", icon: Inbox, group: "Daily operations" },
    { id: "review", label: "Review queue", icon: ClipboardCheck },
    { id: "complaints", label: "Complaints", icon: MessageSquareWarning },
    { id: "field-app", label: "Field app", icon: Smartphone },
    {
      id: "attendance-dashboard",
      label: "Attendance dashboard",
      icon: CheckCircle2,
      group: "Attendance portal",
    },
    { id: "attendance", label: "Mark attendance", icon: CheckCircle2 },
    { id: "names", label: "Names for attendance", icon: Users },
    { id: "history", label: "Daily records", icon: Inbox },
    { id: "changes", label: "Change requests", icon: ShieldCheck },
    ...(canOpenAccountManagement(principal)
      ? [{ id: "accounts", label: "Account management", icon: Settings2, group: "Administration" }]
      : []),
  ];
  const titles: Record<WorkspaceView, [string, string]> = {
    students: [
      "Students",
      "Original school enrollment totals and real student attendance lists by class.",
    ],
    map: ["Facilities & map", "Find institutions on the map and open their original records."],
    inbox: [
      "Reports inbox",
      "Incoming daily attendance and earlier reports from your institutions.",
    ],
    review: ["Review queue", "Submitted attendance and correction requests waiting for checking."],
    employees: [
      "Staff & employees",
      "Add, complete and update staff records, using the designations each institution is allowed.",
    ],
    classes: [
      "Classes & students",
      "Open classes, admit students and keep every student record up to date.",
    ],
    designations: [
      "Designation management",
      "Choose which employee and staff designations each institution may use.",
    ],
    complaints: [
      "Complaints",
      "Record and track institution issues, actions and resolution history.",
    ],
    "field-app": [
      "Field app",
      "A simple workspace for marking and sending daily attendance from the field.",
    ],
    overview: [
      district ? "District dashboard" : office ? "Office dashboard" : "Institution dashboard",
      district
        ? "All original district records, schools, health facilities and people in one place."
        : office
          ? "Original records and services for the institutions assigned to your office."
          : "Your institution’s original information and services.",
    ],
    "attendance-dashboard": [
      "Attendance dashboard",
      "Daily staff and student attendance, submissions and requests for checking.",
    ],
    attendance: [
      "Mark attendance",
      "Choose a person’s status, save the page, then send the complete day.",
    ],
    names: [
      "Names for attendance",
      "Add real staff and student names once. Reuse the list every day.",
    ],
    history: [
      "Daily records",
      "See saved attendance by date and institution, including work not yet sent.",
    ],
    changes: ["Change requests", "Check requests to change attendance that has already been sent."],
    records: [
      "Uploaded information",
      "Your original school, hospital and staff registers are preserved here.",
    ],
    schools: [
      district ? "Schools" : "Your schools",
      "Browse the original school register and open a school to see its details.",
    ],
    health: [
      district ? "Health facilities" : "Your health facilities",
      "Facility information, service availability and staffing from the government register.",
    ],
    offices: ["Administrative offices", "View district offices and their account status."],
    staff: [
      "Staff",
      "Original staff profiles and attendance name lists for your authorized institutions.",
    ],
    reports: [
      "Earlier totals",
      "Earlier summary reports are kept here. Use Daily records for new named attendance.",
    ],
    submit: [
      "Mark attendance",
      "Choose a person’s status, save the page, then send the complete day.",
    ],
    accounts: [
      "Account management",
      "Manage office and institution logins within your assigned scope.",
    ],
  };
  const title = titles[view];
  const currentAllowed = view === "submit" || navigation.some((item) => item.id === view);
  const sidebar = (
    <>
      <a className="live-brand" href="/">
        <span>
          <Building2 />
        </span>
        <div>
          <strong>NWD Connect</strong>
          <small>District management system</small>
        </div>
      </a>

      <nav aria-label="Primary navigation">
        {navigation.map((item) => (
          <div key={item.id} className="live-nav-item">
            {item.group && <p className="live-nav-label">{item.group}</p>}
            <a
              key={item.id}
              href={`/?view=${item.id}`}
              title={item.label}
              aria-current={view === item.id ? "page" : undefined}
            >
              <item.icon aria-hidden />
              <span>{item.label}</span>
              {item.id === "reports" && summary.data && summary.data.pending_review > 0 && (
                <small className="num">{summary.data.pending_review}</small>
              )}
            </a>
          </div>
        ))}
      </nav>
      <div className="live-side-footer">
        <ShieldCheck className="size-5" />
        <div>
          <strong>{principal.display_name}</strong>
          <small>
            {district
              ? "District-wide access"
              : office
                ? "Assigned institutions only"
                : "Your institution only"}
          </small>
        </div>
      </div>
    </>
  );
  return (
    <div
      className={`live-shell ${collapsed ? "is-collapsed" : ""}`}
      onClickCapture={(event) => {
        if (!dirty) return;
        const anchor = (event.target as Element).closest("a[href]");
        if (
          anchor instanceof HTMLAnchorElement &&
          !anchor.hash &&
          !event.ctrlKey &&
          !event.metaKey
        ) {
          event.preventDefault();
          setLeave({ href: anchor.href });
        }
      }}
      onSubmitCapture={(event) => {
        if (dirty) {
          event.preventDefault();
          setLeave({ form: event.target as HTMLFormElement });
        }
      }}
    >
      <a className="live-skip" href="#main-content">
        Skip to content
      </a>
      <aside className="live-sidebar">
        {sidebar}
        <button
          className="live-collapse"
          type="button"
          title={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </aside>
      <div className="live-frame">
        <header className="live-topbar">
          <button
            className="live-mobile-menu"
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <div className="live-breadcrumb">
            <a href="/">Workspace</a>
            <span>/</span>
            <strong>{title[0]}</strong>
          </div>
          <span className="live-scope-pill">
            <ShieldCheck className="size-4" />
            {district ? "Whole district" : office ? "My office" : "My institution"}
          </span>
          <form action="/api/auth/logout" method="post" onSubmit={() => setSigningOut(true)}>
            <button
              className="live-signout"
              type="submit"
              aria-label={signingOut ? "Signing out" : "Sign out"}
              disabled={signingOut}
            >
              <LogOut className="size-4" />
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </form>
        </header>
        <main
          className="live-main"
          id="main-content"
          data-dept={
            view === "schools" || view === "students"
              ? "edu"
              : view === "health"
                ? "health"
                : undefined
          }
        >
          <header className="live-page-header">
            <PageHeader title={title[0]} description={title[1]} />
            <div className="live-header-actions">
              {summary.data && (
                <span className="live-date">
                  Today <strong>{reportDate(summary.data.reporting_date)}</strong>
                </span>
              )}
              <button
                className="auth-secondary"
                type="button"
                aria-label="Refresh dashboard data"
                disabled={dirty}
                onClick={() => {
                  void workspaceClient.invalidateQueries({
                    queryKey: ["workspace", principal.user_id],
                  });
                  void workspaceClient.invalidateQueries({
                    queryKey: ["attendance", principal.user_id],
                  });
                }}
              >
                <RefreshCw className={`size-4 ${summary.isFetching ? "live-refreshing" : ""}`} />
              </button>
            </div>
          </header>
          <div className="att-area-switch" aria-label="Dashboard navigation">
            <a
              href="/?view=overview"
              aria-current={
                [
                  "overview",
                  "records",
                  "schools",
                  "health",
                  "staff",
                  "students",
                  "offices",
                  "reports",
                  "map",
                  "inbox",
                  "review",
                  "complaints",
                  "employees",
                  "classes",
                  "designations",
                ].includes(view)
                  ? "page"
                  : undefined
              }
            >
              <Building2 size={18} />
              Management dashboard
            </a>
            <a
              href="/?view=attendance-dashboard"
              aria-current={
                [
                  "attendance-dashboard",
                  "attendance",
                  "submit",
                  "names",
                  "history",
                  "changes",
                  "field-app",
                ].includes(view)
                  ? "page"
                  : undefined
              }
            >
              <CheckCircle2 size={18} />
              Attendance dashboard
            </a>
          </div>
          {!currentAllowed ? (
            <Empty title="This section is outside your workspace">
              Use the navigation to open one of your authorized sections.
            </Empty>
          ) : view === "map" ? (
            <div className="att-stack">
              {!own && (
                <div className="att-tabs" aria-label="Map institution type">
                  {(["school", "hospital"] as const).map((k) => (
                    <button
                      key={k}
                      aria-pressed={mapKind === k}
                      className={mapKind === k ? "is-active" : ""}
                      onClick={() => setMapKind(k)}
                    >
                      {k === "school" ? "Schools" : "Health facilities"}
                    </button>
                  ))}
                </div>
              )}
              <InstitutionDirectory
                key={mapKind}
                principal={principal}
                kind={mapKind}
                initialSearch={initialSearch}
                showMap
              />
            </div>
          ) : view === "inbox" || view === "review" || view === "field-app" ? (
            <DistrictOperations
              key={view}
              principal={principal}
              view={view}
              institution={institution}
              day={day}
              onDirty={setDirty}
              savedReports={<Reports principal={principal} />}
            />
          ) : view === "complaints" ? (
            <Complaints principal={principal} />
          ) : view === "employees" ? (
            <EmployeeDirectory principal={principal} />
          ) : view === "classes" ? (
            <SchoolStudents principal={principal} />
          ) : view === "designations" ? (
            <DesignationManagement principal={principal} />
          ) : view === "overview" ? (
            summary.isPending ? (
              <Loading />
            ) : summary.isError ? (
              <ErrorState message={summary.error.message} retry={() => void summary.refetch()} />
            ) : (
              <>
                <DistrictDashboard
                  summary={summary.data}
                  principal={principal}
                  incoming={<Reports principal={principal} compact />}
                />
              </>
            )
          ) : [
              "attendance-dashboard",
              "attendance",
              "submit",
              "names",
              "history",
              "changes",
            ].includes(view) ? (
            <AttendanceWorkspace
              principal={principal}
              view={view}
              institution={institution}
              day={day}
              onDirty={setDirty}
            />
          ) : view === "records" ? (
            summary.isPending ? (
              <Loading />
            ) : summary.isError ? (
              <ErrorState message={summary.error.message} retry={() => void summary.refetch()} />
            ) : (
              <>
                <div className="live-kpis">
                  {[
                    {
                      label: "Schools",
                      value: summary.data.schools,
                      detail: district ? "Across the district" : "In your workspace",
                      icon: GraduationCap,
                      tone: "education",
                      href: "schools",
                    },
                    {
                      label: "Health facilities",
                      value: summary.data.hospitals,
                      detail: district ? "Across the district" : "In your workspace",
                      icon: HeartPulse,
                      tone: "health",
                      href: "health",
                    },
                    {
                      label: "HR source rows",
                      value: summary.data.named_staff,
                      detail: "Original rows, including entries awaiting verification",
                      icon: Users,
                      tone: "staff",
                      href: "staff",
                    },
                    {
                      label: "Students enrolled",
                      value: summary.data.students,
                      detail: `Source figures from ${summary.data.student_records} schools`,
                      icon: GraduationCap,
                      tone: "students",
                      href: "schools",
                    },
                  ]
                    .filter(
                      (card) =>
                        !own ||
                        (own.tenant_kind === "school"
                          ? ["schools"].includes(card.href)
                          : ["health", "staff"].includes(card.href)),
                    )
                    .map((card) => (
                      <a
                        className={`panel live-kpi tone-${card.tone}`}
                        key={card.label}
                        href={`/?view=${card.href}`}
                      >
                        <div>
                          <span className="live-kpi-icon">
                            <card.icon />
                          </span>
                          <ArrowUpRight className="size-4" />
                        </div>
                        <strong className="num">{formatNumber(card.value)}</strong>
                        <h2>{card.label}</h2>
                        <p>{card.detail}</p>
                      </a>
                    ))}
                </div>
                <section className="panel att-reference">
                  <Building2 />
                  <div>
                    <h2>The original registers are safe here</h2>
                    <p>
                      Open a school, health facility or staff record to read its uploaded details.
                      These figures are kept for reference and do not change when you mark daily
                      attendance.
                    </p>
                    <p>
                      Daily attendance is saved separately by person and date. Student enrollment
                      totals do not mean individual student names have already been added.
                    </p>
                  </div>
                  <a className="auth-secondary" href="/?view=attendance-dashboard">
                    Go to attendance dashboard
                    <ArrowUpRight size={17} />
                  </a>
                </section>
              </>
            )
          ) : view === "students" ? (
            <Students
              principal={principal}
              institution={institution}
              initialSearch={initialSearch}
              dirty={dirty}
              onDirty={setDirty}
            />
          ) : view === "schools" || view === "health" ? (
            <ReferenceRegister
              key={view}
              principal={principal}
              kind={view === "schools" ? "school" : "hospital"}
              initialSearch={initialSearch}
              institution={institution}
              recordTab={recordTab}
              onDirty={setDirty}
            />
          ) : view === "offices" ? (
            <InstitutionDirectory
              key={view}
              principal={principal}
              kind="office"
              initialSearch={initialSearch}
            />
          ) : view === "staff" ? (
            <div className="att-stack">
              <div className="att-tabs" aria-label="Staff sections">
                {(!own || own.tenant_kind === "hospital") && (
                  <button
                    className={staffTab === "source" ? "is-active" : ""}
                    aria-pressed={staffTab === "source"}
                    disabled={dirty}
                    onClick={() => setStaffTab("source")}
                  >
                    Uploaded staff profiles
                  </button>
                )}
                <button
                  className={staffTab === "names" ? "is-active" : ""}
                  aria-pressed={staffTab === "names"}
                  disabled={dirty}
                  onClick={() => setStaffTab("names")}
                >
                  Attendance name lists
                </button>
                {(!own || own.tenant_kind === "school") && (
                  <button
                    className={staffTab === "schools" ? "is-active" : ""}
                    aria-pressed={staffTab === "schools"}
                    disabled={dirty}
                    onClick={() => setStaffTab("schools")}
                  >
                    School staffing & heads
                  </button>
                )}
              </div>
              {staffTab === "source" ? (
                <ReferenceStaff
                  principal={principal}
                  institution={institution}
                  onDirty={setDirty}
                />
              ) : staffTab === "schools" ? (
                <ReferenceRegister
                  principal={principal}
                  kind="school"
                  initialSearch={initialSearch}
                  onDirty={setDirty}
                />
              ) : (
                <AttendanceWorkspace
                  principal={principal}
                  view="names"
                  institution={institution}
                  day={day}
                  onDirty={setDirty}
                />
              )}
            </div>
          ) : view === "reports" ? (
            <Reports principal={principal} />
          ) : (
            <AccountManagement principal={principal} />
          )}
          <footer className="live-footer">
            <ShieldCheck className="size-4" />
            Your account shows only the institutions and reports assigned to you.
          </footer>
        </main>
      </div>
      <Dialog
        open={!!leave}
        onOpenChange={(v) => {
          if (!v) setLeave(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Leave without saving?</DialogTitle>
          <DialogDescription>
            You have attendance choices that have not been saved. Go back to review and save them,
            or discard these choices.
          </DialogDescription>
          <div className="att-dialog-actions">
            <button className="auth-secondary" onClick={() => setLeave(null)}>
              Go back
            </button>
            <button
              className="auth-primary"
              onClick={() => {
                const next = leave;
                setDirty(false);
                setLeave(null);
                if (next?.href) window.location.assign(next.href);
                else if (next?.form) HTMLFormElement.prototype.submit.call(next.form);
              }}
            >
              Discard & leave
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={mobile} onOpenChange={setMobile}>
        <DialogContent className="live-nav-drawer translate-x-0 translate-y-0">
          <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
          <DialogDescription className="sr-only">
            Open an authorized section of your workspace.
          </DialogDescription>
          {sidebar}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InstitutionDirectory({
  principal,
  kind,
  initialSearch,
  showMap = false,
}: {
  principal: AccessContext;
  kind: "school" | "hospital" | "office";
  initialSearch?: string;
  showMap?: boolean;
}) {
  const [page, setPage] = useState(1);
  const search = useSearch(initialSearch);
  const [section, setSection] = useState("");
  const [selected, setSelected] = useState<Institution | null>(null);
  useEffect(() => setPage(1), [search.search, section]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "institutions", kind, search.search, section, page],
    queryFn: async () =>
      pageSchema(institutionSchema).parse(
        await api(
          `institutions?${new URLSearchParams({ kind, search: search.search, page: String(page), ...(section ? { section } : {}) })}`,
        ),
      ),
    retry: 1,
  });
  return (
    <section className="panel live-directory">
      <div className="live-toolbar">
        <label className="account-search">
          <Search className="size-4" />
          <input
            aria-label="Search register"
            placeholder="Search by institution name or code"
            value={search.input}
            onChange={(e) => search.setInput(e.target.value)}
            maxLength={100}
          />
        </label>
        <label className="live-filter">
          Gender
          <select value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="">All genders</option>
            <option>Male</option>
            <option>Female</option>
          </select>
        </label>
        <span className="live-source-note">Original government register</span>
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        <>
          {showMap && <FacilityLocations institutions={query.data.rows} onOpen={setSelected} />}
          {!query.data.rows.length ? (
            <Empty title="No matching institutions">
              Try another search or gender filter. Offices see only their assigned institutions.
            </Empty>
          ) : (
            <div className="account-ledger-wrap">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th>Gender / area</th>
                    <th>Register status</th>
                    <th>Supervising office</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Institution">
                        <button
                          className="live-record-link"
                          type="button"
                          onClick={() => setSelected(row)}
                        >
                          {row.name}
                        </button>
                        <small>{row.code ?? "Code not stated"}</small>
                      </td>
                      <td data-label="Gender / area">
                        {row.section ?? "Not recorded"}
                        <small>
                          {[row.sub_division, row.tehsil].filter(Boolean).join(" · ") ||
                            "Area not stated"}
                        </small>
                      </td>
                      <td data-label="Register status">
                        <span
                          className={`account-state ${row.operational === null ? "is-missing" : row.operational ? "is-active" : "is-inactive"}`}
                        >
                          {row.operational === null
                            ? "Office"
                            : row.operational
                              ? "Functional"
                              : "Non-functional / closed"}
                        </span>
                      </td>
                      <td data-label="Supervising office">
                        {row.office_name ??
                          (row.kind === "office" ? "District administration" : "DC review")}
                      </td>
                      <td data-label="Details">
                        <button
                          className="live-row-button"
                          type="button"
                          onClick={() => setSelected(row)}
                        >
                          View uploaded details <ArrowUpRight className="size-4" />
                        </button>
                        {row.kind !== "office" && (
                          <a
                            className="live-row-button"
                            href={attendanceLink("attendance", row.id)}
                          >
                            Open daily attendance <ArrowUpRight className="size-4" />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pages page={page} total={query.data.total} onChange={setPage} />
        </>
      )}
      {selected && <InstitutionDetails institution={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
function FacilityLocations({
  institutions,
  onOpen,
}: {
  institutions: Institution[];
  onOpen: (i: Institution) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const points = useMemo(
    () =>
      institutions.flatMap((institution) => {
        const lat = institution.source_record?.["lat"],
          lng = institution.source_record?.["lng"];
        return typeof lat === "number" &&
          typeof lng === "number" &&
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180
          ? [{ institution, lat, lng }]
          : [];
      }),
    [institutions],
  );
  return (
    <section className="operations-map">
      <div className="att-section-title">
        <div>
          <h2>Recorded facility locations</h2>
          <p>
            {points.length} of {institutions.length} institutions on this page have recorded
            coordinates. Use search or Next to view more.
          </p>
        </div>
      </div>
      {points.length ? (
        mounted ? (
          <Suspense fallback={<Loading />}>
            <FacilityMap points={points} onOpen={onOpen} />
          </Suspense>
        ) : (
          <Loading />
        )
      ) : (
        <Empty title="No recorded locations on this page">
          The institutions are still listed below. Their locations have not been estimated.
        </Empty>
      )}
      <p className="live-source-note">
        S = School · H = Health facility. Select a pin to open its uploaded details.
      </p>
    </section>
  );
}
function InstitutionDetails({
  institution,
  onClose,
}: {
  institution: Institution;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="live-detail-dialog">
        <DialogTitle>{institution.name}</DialogTitle>
        <DialogDescription>
          {institution.code ?? "Code not stated"} · {institution.section ?? "Gender not recorded"} ·{" "}
          {institution.office_name ?? "District administration"}
        </DialogDescription>
        <dl className="live-detail-grid">
          {Object.entries(institution.source_record ?? {}).map(([key, value]) => (
            <div key={key}>
              <dt>{sourceFieldLabel(key)}</dt>
              <dd>{sourceFieldValue(key, value)}</dd>
            </div>
          ))}
        </dl>
        {institution.source_record === null && (
          <p className="live-muted">
            {institution.name} is an administrative office. Its account and scope are managed by the
            Deputy Commissioner.
          </p>
        )}
        <p className="live-source-note">
          Copied from the original government register. Missing values remain unstated.
        </p>
      </DialogContent>
    </Dialog>
  );
}
const staffFieldNames: Record<string, string> = {
  name: "Staff name",
  designation: "Designation",
  contact: "Contact",
  reportsTo: "Reports to",
  jurisdiction: "Jurisdiction",
  jobDescription: "Job description",
  facilityName: "Registered institution",
  sourceFacilityName: "Institution in the HR return",
  facilityCode: "Facility code",
  subDivision: "Sub-division",
  tehsil: "Tehsil",
  serial: "Source row number",
};
function StaffDirectory({ principal }: { principal: AccessContext }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const search = useSearch();
  useEffect(() => setPage(1), [search.search]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "staff", search.search, page],
    queryFn: async () =>
      pageSchema(staffSchema).parse(
        await api(`staff?${new URLSearchParams({ search: search.search, page: String(page) })}`),
      ),
    retry: 1,
  });
  return (
    <section className="panel live-directory">
      <div className="live-toolbar">
        <label className="account-search">
          <Search className="size-4" />
          <input
            aria-label="Search health staff"
            placeholder="Search staff name or designation"
            value={search.input}
            onChange={(e) => search.setInput(e.target.value)}
            maxLength={100}
          />
        </label>
        <span className="live-source-note">
          Named health staff only · school teachers remain source totals
        </span>
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.data.rows.length ? (
            <div className="account-ledger-wrap">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Staff member</th>
                    <th>Institution</th>
                    <th>Area</th>
                    <th>Contact</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Staff member">
                        <button
                          className="live-record-link"
                          type="button"
                          onClick={() => setSelected(row)}
                        >
                          {row.name}
                        </button>
                        <small>{row.designation ?? "Designation not stated"}</small>
                      </td>
                      <td data-label="Institution">
                        {row.institution_name ?? "Not stated"}
                        {!row.institution_id && (
                          <small>Source row awaiting institution match · DC only</small>
                        )}
                      </td>
                      <td data-label="Area">
                        {[row.sub_division, row.tehsil].filter(Boolean).join(" · ") || "Not stated"}
                      </td>
                      <td data-label="Contact">{row.contact ?? "Not stated"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No named health staff in this scope">
              School teacher totals are shown in the school register. No individual school staff
              records have been invented.
            </Empty>
          )}
          <Pages page={page} total={query.data.total} onChange={setPage} />
        </>
      )}
      {selected && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <DialogContent className="live-detail-dialog">
            <DialogTitle>{selected.name}</DialogTitle>
            <DialogDescription>
              {selected.designation ?? "Designation not stated"} ·{" "}
              {selected.institution_name ?? "Institution not matched"}
            </DialogDescription>
            <dl className="live-detail-grid">
              {Object.entries(selected.source_record)
                .filter(([key]) => staffFieldNames[key])
                .map(([key, value]) => (
                  <div key={key}>
                    <dt>{staffFieldNames[key]}</dt>
                    <dd>{value === null ? "Not stated" : String(value)}</dd>
                  </div>
                ))}
            </dl>
            <p className="live-source-note">
              Original HR source record. Missing values remain unstated.
            </p>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function Reports({ principal, compact = false }: { principal: AccessContext; compact?: boolean }) {
  const [page, setPage] = useState(1);
  const search = useSearch();
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<IncomingReport | null>(null);
  useEffect(() => setPage(1), [search.search, status]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "reports", page, search.search, status],
    queryFn: async () =>
      pageSchema(reportSchema).parse(
        await api(
          `reports?${new URLSearchParams({ page: String(page), search: search.search, ...(status ? { status } : {}) })}`,
        ),
      ),
    refetchInterval: 30000,
    retry: 1,
  });
  return (
    <section className="panel live-directory">
      <div className="live-section-heading">
        <div>
          <p className="page-eyebrow">{compact ? "Saved information" : "Saved reports"}</p>
          <h2>{compact ? "Saved summary reports" : "Earlier summary reports"}</h2>
        </div>
        {compact && (
          <a className="live-text-link" href="/?view=reports">
            View all <ArrowUpRight className="size-4" />
          </a>
        )}
      </div>
      {!compact && (
        <div className="live-toolbar">
          <label className="account-search">
            <Search className="size-4" />
            <input
              aria-label="Search reports"
              placeholder="Search institution name or code"
              value={search.input}
              onChange={(e) => search.setInput(e.target.value)}
              maxLength={100}
            />
          </label>
          <label className="live-filter">
            Report status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All reports</option>
              <option value="received">Received</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        </div>
      )}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState message={query.error.message} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.data.rows.length ? (
            <div className="account-ledger-wrap">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th>Reporting day</th>
                    <th>Staff present</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(compact ? query.data.rows.slice(0, 5) : query.data.rows).map((row) => (
                    <tr key={row.id}>
                      <td data-label="Institution">
                        <button
                          className="live-record-link"
                          type="button"
                          onClick={() => setSelected(row)}
                        >
                          {row.institution_name}
                        </button>
                        <small>{row.kind === "school" ? "School" : "Health facility"}</small>
                      </td>
                      <td data-label="Reporting day">{reportDate(row.report_date)}</td>
                      <td data-label="Staff present" className="num">
                        {row.staff_present} / {row.staff_total}
                      </td>
                      <td data-label="Status">
                        <StatusBadge status={row.status} />
                      </td>
                      <td data-label="Actions">
                        <button
                          className="live-row-button"
                          type="button"
                          onClick={() => setSelected(row)}
                        >
                          {row.can_review ? "View / review" : "View report"}
                          <ArrowUpRight className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No earlier summary reports">
              {search.search || status
                ? "Try different search or status filters."
                : "New named attendance appears in Daily records. This section keeps earlier totals for reference."}
            </Empty>
          )}
          {!compact && <Pages page={page} total={query.data.total} onChange={setPage} />}
        </>
      )}
      {selected && (
        <ReportDetails principal={principal} report={selected} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}
function ReportDetails({
  principal,
  report,
  onClose,
}: {
  principal: AccessContext;
  report: IncomingReport;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const request = useRef<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="live-detail-dialog">
        <DialogTitle>{report.institution_name}</DialogTitle>
        <DialogDescription>
          Daily report · {reportDate(report.report_date)} · submitted{" "}
          {reportDate(report.submitted_at)}
        </DialogDescription>
        <StatusBadge status={report.status} />
        <dl className="live-detail-grid">
          <div>
            <dt>Staff present / total</dt>
            <dd className="num">
              {report.staff_present} / {report.staff_total}
            </dd>
          </div>
          {report.kind === "school" ? (
            <div>
              <dt>Students present / total</dt>
              <dd className="num">
                {report.students_present} / {report.students_total}
              </dd>
            </div>
          ) : (
            <div>
              <dt>Patients seen</dt>
              <dd className="num">{report.patients_seen}</dd>
            </div>
          )}
          <div className="live-detail-wide">
            <dt>Institution notes</dt>
            <dd>{report.notes || "No notes provided."}</dd>
          </div>
        </dl>
        {report.can_review && (
          <form
            className="account-form"
            onChange={() => {
              request.current = null;
            }}
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              setBusy(true);
              setError("");
              request.current ??= crypto.randomUUID();
              try {
                await api("review", {
                  report_id: report.id,
                  status: fields.get("status"),
                  reason: fields.get("reason"),
                  request_id: request.current,
                });
                await client.invalidateQueries({ queryKey: ["workspace", principal.user_id] });
                onClose();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Review could not be saved.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>Review this report</h3>
            <label>
              Decision
              <select name="status">
                <option value="verified">Verify report</option>
                <option value="rejected">Reject report</option>
              </select>
            </label>
            <label>
              Review reason
              <textarea name="reason" required minLength={8} maxLength={500} />
            </label>
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <button className="auth-primary" type="submit" disabled={busy}>
              {busy ? "Saving review…" : "Save review"}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
