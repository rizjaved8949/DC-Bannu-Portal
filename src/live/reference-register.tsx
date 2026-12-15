import {
  sourceFieldLabels as sourceLabels,
  sourceFieldLabel,
  sourceFieldValue,
} from "@/lib/workspace/source-fields";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  GraduationCap,
  HeartPulse,
  Search,
  Printer,
  MapPin,
  BookOpen,
  RefreshCw,
} from "lucide-react";
import type { AccessContext } from "@/lib/auth/contracts";
import { institutionSchema, type Institution } from "@/lib/workspace/contracts";
import {
  registerApi,
  registerPageSchema,
  registerFiltersSchema,
  exportRegister,
  type RegisterFilters,
  type RegisterSnapshot,
} from "@/lib/workspace/register";
import { KpiTile } from "@/components/dcms/kpi-tile";
import { AttendanceWorkspace } from "./attendance";

export const figure = (value: unknown) =>
  typeof value === "number"
    ? value.toLocaleString("en-GB")
    : typeof value === "string" && value
      ? value
      : "Not supplied";
export function RegisterLoading() {
  return (
    <div className="live-loading" role="status" aria-label="Loading original records">
      <span />
      <span />
      <span />
    </div>
  );
}
export function RegisterFailure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="live-empty" role="alert">
      <BookOpen />
      <h3>Could not open these records</h3>
      <p>{error.message}</p>
      <button className="auth-secondary" onClick={retry}>
        <RefreshCw size={16} />
        Try again
      </button>
    </div>
  );
}
export function RegisterPanel({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="panel reference-panel">
      <header>
        <h2>{title}</h2>
        {aside}
      </header>
      <div className="reference-panel-body">{children}</div>
    </section>
  );
}
export function SourceStatus({ value }: { value: unknown }) {
  return (
    <span
      className={`source-status ${value === "Functional" ? "source-functional" : value === "Closed" ? "source-closed" : "source-other"}`}
    >
      <span aria-hidden>{value === "Functional" ? "✓" : value === "Closed" ? "×" : "!"}</span>
      {figure(value)}
    </span>
  );
}

export function RegisterFiltersBar({
  filters,
  onChange,
  facets,
  children,
}: {
  filters: RegisterFilters;
  onChange: (filters: RegisterFilters) => void;
  facets?: { sub_division: string[]; tehsil: string[]; category: string[] } | undefined;
  children?: ReactNode;
}) {
  function select(key: keyof RegisterFilters, label: string, options: string[]) {
    return (
      <label className="reference-filter" key={key}>
        {label}
        <select
          value={filters[key]}
          onChange={(e) =>
            onChange({
              ...filters,
              [key]: e.target.value,
              ...(key === "sub_division" ? { tehsil: "" } : {}),
            })
          }
        >
          <option value="">All</option>
          {options.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="filter-toolbar reference-toolbar no-print">
      {select("sub_division", "Sub-division", facets?.sub_division ?? [])}
      {select("tehsil", "Tehsil", facets?.tehsil ?? [])}
      {select("section", "Gender", ["Male", "Female"])}
      {select(
        "category",
        filters.kind === "school" ? "School level" : "Category",
        facets?.category ?? [],
      )}
      {select("status", "Register status", ["Functional", "Non-functional", "Closed"])}
      <label className="reference-filter reference-search">
        Find an institution
        <span>
          <Search size={16} />
          <input
            aria-label="Search register"
            maxLength={100}
            placeholder="Name, code, village or principal"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
          />
        </span>
      </label>
      <button
        className="live-text-link"
        onClick={() => onChange(registerFiltersSchema.parse({ kind: filters.kind }))}
      >
        Reset filters
      </button>
      {children}
    </div>
  );
}

export function RegisterPages({
  page,
  size,
  total,
  onPage,
  onSize,
}: {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="account-pagination reference-pagination no-print">
      <label>
        Rows per page{" "}
        <select
          aria-label="Rows per page"
          value={size}
          onChange={(e) => {
            onSize(Number(e.target.value));
            onPage(1);
          }}
        >
          {[10, 20, 50].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <span className="num">
        {total ? (page - 1) * size + 1 : 0}–{Math.min(page * size, total)} of {figure(total)}
      </span>
      <div>
        <button
          className="auth-secondary"
          disabled={page === 1}
          onClick={() => onPage(1)}
          aria-label="First page"
        >
          «
        </button>
        <button className="auth-secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <label className="reference-page-select">
          Page
          <select
            aria-label="Go to page"
            value={Math.min(page, pages)}
            onChange={(e) => onPage(Number(e.target.value))}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
          </select>
          <span>of {pages}</span>
        </label>
        <button
          className="auth-secondary"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function SourceInsights({
  snapshot,
  kind,
}: {
  snapshot: RegisterSnapshot;
  kind: "school" | "hospital";
}) {
  const rows =
    kind === "school"
      ? [
          [
            "Students enrolled",
            snapshot.students,
            `Source figures in ${snapshot.student_records} schools`,
          ],
          [
            "Teachers on register",
            snapshot.teachers,
            `Source figures in ${snapshot.teacher_records} schools`,
          ],
          ["Functional schools", snapshot.functional, "Status in the uploaded register"],
          [
            "Non-functional / closed",
            snapshot.nonfunctional + snapshot.closed,
            "Original status and reasons retained",
          ],
        ]
      : [
          ["Health facilities", snapshot.hospitals, "Original government register"],
          ["Functional facilities", snapshot.functional, "Status in the uploaded register"],
          [
            "Known vacant posts",
            snapshot.posts.some((p) => p.known)
              ? snapshot.posts.reduce((n, p) => n + (p.vacancies ?? 0), 0)
              : null,
            "Only posts with both supplied figures",
          ],
          [
            "Emergency service",
            snapshot.services.find((s) => s["name"] === "Emergency")?.available ?? 0,
            "Facilities with a recorded available service",
          ],
        ];
  return (
    <div className="reference-kpis">
      {rows.map(([label, value, sub], i) => (
        <KpiTile
          key={String(label)}
          label={String(label)}
          value={figure(value)}
          sub={String(sub)}
          tone={(["neutral", "sent", "verified", "pending"] as const)[i]!}
        />
      ))}
    </div>
  );
}

export function ReferenceRegister({
  principal,
  kind,
  initialSearch = "",
  institution,
  recordTab,
  onDirty,
  expandInsights = false,
}: {
  principal: AccessContext;
  kind: "school" | "hospital";
  initialSearch?: string;
  institution?: string | undefined;
  recordTab?: string | undefined;
  onDirty: (dirty: boolean) => void;
  expandInsights?: boolean;
}) {
  const [filters, setFilters] = useState(() =>
    registerFiltersSchema.parse({ kind, search: initialSearch }),
  );
  const [debounced, setDebounced] = useState(filters);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(filters);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [filters]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "reference-register", debounced, page, size],
    queryFn: async () =>
      registerPageSchema.parse(
        await registerApi(
          "register?" +
            new URLSearchParams({ ...debounced, page: String(page), size: String(size) }),
        ),
      ),
    retry: 1,
    enabled: !institution,
  });
  if (institution)
    return (
      <InstitutionRecord
        key={institution}
        principal={principal}
        id={institution}
        kind={kind}
        initialTab={recordTab}
        onDirty={onDirty}
      />
    );
  const school = kind === "school";
  const changing = JSON.stringify(filters) !== JSON.stringify(debounced);
  const Icon = school ? GraduationCap : HeartPulse;
  return (
    <div className="att-stack reference-register" data-dept={school ? "edu" : "health"}>
      <RegisterFiltersBar filters={filters} facets={query.data?.facets} onChange={setFilters} />
      <section className="panel reference-hero">
        <div className="reference-hero-icon">
          <Icon size={28} />
        </div>
        <div>
          <p className="page-eyebrow">{school ? "Education register" : "Health register"}</p>
          <h2>{school ? "Every school. One clear view." : "Every facility. A clearer picture."}</h2>
          <p>Original government records, with daily attendance in its own portal.</p>
        </div>
        <div className="reference-hero-count">
          <strong className="num">
            {query.data && !changing ? figure(query.data.total) : "—"}
          </strong>
          <span>{school ? "schools" : "facilities"} in this view</span>
        </div>
      </section>
      {query.isPending || changing ? (
        <RegisterLoading />
      ) : query.isError ? (
        <RegisterFailure error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <details className="panel reference-insights" open={expandInsights}>
            <summary>
              {school ? "School" : "Health facility"} insights{" "}
              <span>Enrollment, staffing and register status</span>
            </summary>
            <SourceInsights snapshot={query.data.snapshot} kind={kind} />
          </details>
          <section className="panel reference-table-panel">
            <header>
              <div>
                <h2>{school ? "School directory" : "Health facility directory"}</h2>
                <p>Open a name to see its complete record.</p>
              </div>
              <div className="district-actions no-print">
                <button
                  className="auth-secondary"
                  onClick={() =>
                    exportRegister(
                      school ? "school-register-page" : "health-register-page",
                      [
                        "Name",
                        "Code",
                        "Gender",
                        "Sub-division",
                        "Tehsil",
                        "Category",
                        "Status",
                        ...(school
                          ? ["Students", "Teachers", "Principal"]
                          : [
                              "Doctors sanctioned",
                              "Doctors filled",
                              "Paramedics sanctioned",
                              "Paramedics filled",
                              "Support sanctioned",
                              "Support filled",
                            ]),
                      ],
                      query.data.rows.map((r) => [
                        r.name,
                        r.code,
                        r.section,
                        r.sub_division,
                        r.tehsil,
                        r.source_record?.[school ? "level" : "typeText"],
                        r.source_record?.["status"],
                        ...(school
                          ? [
                              r.source_record?.["students"],
                              r.source_record?.["teachers"],
                              r.source_record?.["principal"],
                            ]
                          : [
                              r.source_record?.["doctorsSanctioned"],
                              r.source_record?.["doctorsFilled"],
                              r.source_record?.["paramedicsSanctioned"],
                              r.source_record?.["paramedicsFilled"],
                              r.source_record?.["supportSanctioned"],
                              r.source_record?.["supportFilled"],
                            ]),
                      ]),
                    )
                  }
                >
                  <Download size={16} />
                  Export this page
                </button>
                <button className="auth-secondary" onClick={() => window.print()}>
                  <Printer size={16} />
                  Print / PDF
                </button>
              </div>
            </header>
            <div className="reference-table-tools">
              <span>Government source data · missing figures stay marked “Not supplied”</span>
              <label>
                Sort by{" "}
                <select
                  value={filters.sort}
                  onChange={(e) =>
                    setFilters({ ...filters, sort: e.target.value as RegisterFilters["sort"] })
                  }
                >
                  <option value="source">Source order</option>
                  <option value="name">Name A–Z</option>
                  {school && (
                    <>
                      <option value="students">Most students</option>
                      <option value="teachers">Most teachers</option>
                    </>
                  )}
                </select>
              </label>
            </div>
            {query.data.rows.length ? (
              <div className="account-ledger-wrap">
                <table className="ledger reference-ledger">
                  <thead>
                    <tr>
                      <th>{school ? "School" : "Facility"}</th>
                      <th>{school ? "EMIS" : "Code"}</th>
                      <th>Sub-division</th>
                      <th>Tehsil / location</th>
                      <th>{school ? "Level" : "Category"}</th>
                      <th>Register status</th>
                      {school ? (
                        <>
                          <th className="num">Students</th>
                          <th className="num">Teachers</th>
                          <th>Principal</th>
                        </>
                      ) : (
                        <>
                          <th>Doctor posts</th>
                          <th>Paramedic posts</th>
                          <th>Support posts</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {query.data.rows.map((row) => {
                      const s = row.source_record ?? {};
                      return (
                        <tr key={row.id}>
                          <td data-label={school ? "School" : "Facility"}>
                            <a
                              className="live-record-link"
                              href={`/?view=${school ? "schools" : "health"}&institution=${row.id}`}
                            >
                              {row.name}
                              <ArrowUpRight size={13} />
                            </a>
                            <small>{row.section ?? "Gender not supplied"}</small>
                          </td>
                          <td data-label={school ? "EMIS" : "Code"} className="num">
                            {figure(row.code)}
                          </td>
                          <td data-label="Sub-division">{figure(row.sub_division)}</td>
                          <td data-label="Tehsil / location">
                            {figure(row.tehsil)}
                            <small>{figure(s[school ? "village" : "unionCouncil"])}</small>
                          </td>
                          <td data-label={school ? "Level" : "Category"}>
                            {figure(s[school ? "level" : "typeText"])}
                          </td>
                          <td data-label="Register status">
                            <SourceStatus value={s["status"]} />
                          </td>
                          {school ? (
                            <>
                              <td data-label="Students" className="num">
                                {figure(s["students"])}
                              </td>
                              <td data-label="Teachers" className="num">
                                {figure(s["teachers"])}
                              </td>
                              <td data-label="Principal">{figure(s["principal"])}</td>
                            </>
                          ) : (
                            ["doctors", "paramedics", "support"].map((role, i) => (
                              <td
                                key={role}
                                data-label={["Doctor posts", "Paramedic posts", "Support posts"][i]}
                              >
                                <strong className="num">
                                  {figure(s[role + "Filled"])} / {figure(s[role + "Sanctioned"])}
                                </strong>
                                <small>filled / sanctioned</small>
                              </td>
                            ))
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="live-empty">
                <Search />
                <h3>No matching institutions</h3>
                <p>Try another name or reset the filters.</p>
                <button
                  className="auth-secondary"
                  onClick={() => setFilters(registerFiltersSchema.parse({ kind }))}
                >
                  Reset filters
                </button>
              </div>
            )}
            <RegisterPages
              page={page}
              size={size}
              total={query.data.total}
              onPage={setPage}
              onSize={setSize}
            />
          </section>
        </>
      )}
    </div>
  );
}

function SourceFields({ institution }: { institution: Institution }) {
  return (
    <dl className="reference-fields">
      <div>
        <dt>Gender</dt>
        <dd>{figure(institution.section)}</dd>
      </div>
      <div>
        <dt>Assigned office</dt>
        <dd>{institution.office_name ?? "District administration"}</dd>
      </div>
      {Object.entries(institution.source_record ?? {}).map(([key, value]) => (
        <div key={key}>
          <dt>{sourceFieldLabel(key)}</dt>
          <dd>{sourceFieldValue(key, value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function InstitutionRecord({
  principal,
  id,
  kind,
  initialTab,
  onDirty,
}: {
  principal: AccessContext;
  id: string;
  kind: "school" | "hospital";
  initialTab?: string | undefined;
  onDirty: (dirty: boolean) => void;
}) {
  const school = kind === "school";
  const tabs = school
    ? [
        ["register", "Register"],
        ["today", "Today"],
        ["history", "Attendance history"],
        ["students", "Students"],
        ["staff", "Staff attendance"],
        ["profile", "Institution record"],
      ]
    : [
        ["register", "Shift & staffing"],
        ["patients", "Patients"],
        ["doctors", "Doctors"],
        ["billing", "Billing"],
        ["attendance", "Attendance"],
        ["profile", "Institution record"],
      ];
  const tab = tabs.some(([key]) => key === initialTab) ? initialTab! : "register";
  const [subtab, setSubtab] = useState("profile");
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "institution", id],
    queryFn: async () =>
      institutionSchema.parse(await registerApi("institution?id=" + encodeURIComponent(id))),
    retry: 1,
  });
  if (query.isPending) return <RegisterLoading />;
  if (query.isError)
    return <RegisterFailure error={query.error} retry={() => void query.refetch()} />;
  const record = query.data;
  const src = record.source_record ?? {};
  if (record.kind !== kind)
    return (
      <div className="att-notice">
        This record belongs to another register.{" "}
        <a
          href={`/?view=${record.kind === "school" ? "schools" : "health"}&institution=${record.id}`}
        >
          Open its register
        </a>
      </div>
    );
  const attendanceView =
    tab === "history" ? "history" : tab === "students" ? "names" : "attendance";
  return (
    <div className="att-stack reference-record" data-dept={school ? "edu" : "health"}>
      <a className="live-text-link" href={`/?view=${school ? "schools" : "health"}`}>
        <ArrowLeft size={16} />
        All {school ? "schools" : "health facilities"}
      </a>
      <section className="panel reference-record-header">
        <p className="page-eyebrow">{school ? "School register" : "Health facility register"}</p>
        <h2>{record.name}</h2>
        <p>
          <MapPin size={15} />
          {[record.sub_division, record.tehsil, src[school ? "village" : "unionCouncil"]]
            .filter(Boolean)
            .join(" · ") || "Location not supplied"}
        </p>
        <div className="reference-record-meta">
          <span>
            {school ? "EMIS" : "Facility code"}{" "}
            <strong className="num">{figure(record.code)}</strong>
          </span>
          <span>
            Gender <strong>{figure(record.section)}</strong>
          </span>
          <span>
            Office <strong>{record.office_name ?? "District administration"}</strong>
          </span>
          <SourceStatus value={src["status"]} />
        </div>
      </section>
      <div className="reference-kpis">
        {(school
          ? [
              ["Students enrolled", src["students"]],
              ["Teachers on register", src["teachers"]],
              ["Principal / head", src["principal"]],
              ["School level", src["level"]],
            ]
          : [
              [
                "Doctors filled / sanctioned",
                `${figure(src["doctorsFilled"])} / ${figure(src["doctorsSanctioned"])}`,
              ],
              [
                "Paramedics filled / sanctioned",
                `${figure(src["paramedicsFilled"])} / ${figure(src["paramedicsSanctioned"])}`,
              ],
              [
                "Support filled / sanctioned",
                `${figure(src["supportFilled"])} / ${figure(src["supportSanctioned"])}`,
              ],
              ["Facility category", src["typeText"]],
            ]
        ).map(([label, value], i) => (
          <KpiTile
            key={String(label)}
            className="reference-record-kpi"
            label={String(label)}
            value={figure(value)}
            sub="Original government register"
            tone={(["neutral", "sent", "verified", "pending"] as const)[i]!}
          />
        ))}
      </div>
      <nav className="reference-record-tabs no-print" aria-label="Institution record sections">
        {tabs.map(([key, label]) => (
          <a
            key={key}
            aria-current={tab === key ? "page" : undefined}
            href={`/?view=${school ? "schools" : "health"}&institution=${id}&recordTab=${key}`}
          >
            {label}
          </a>
        ))}
      </nav>
      {["today", "history", "students", "staff", "attendance"].includes(tab) ? (
        <>
          <div className="att-notice">
            {tab === "students"
              ? "The register gives enrollment totals. Add real student names to the attendance list when available."
              : "Daily attendance is saved separately from the original register. Only recorded attendance appears here."}
          </div>
          <AttendanceWorkspace
            key={tab}
            principal={principal}
            institution={id}
            view={attendanceView}
            initialType={tab === "students" ? "student" : "staff"}
            onDirty={onDirty}
          />
        </>
      ) : tab === "profile" ? (
        <>
          <div className="att-tabs no-print" aria-label="Institution information">
            {[
              ["profile", "Institution profile"],
              ...(!school ? [["assets", "Asset register"]] : []),
              ["followups", "Follow-ups"],
            ].map(([key, label]) => (
              <button
                key={key}
                className={key === subtab ? "is-active" : ""}
                aria-pressed={key === subtab}
                onClick={() => setSubtab(key ?? "profile")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="district-actions no-print">
            <a className="auth-secondary" href="/?view=complaints">
              View / record an issue
              <ArrowUpRight size={15} />
            </a>
            <a className="auth-secondary" href={`/?view=history&institution=${id}`}>
              Daily records
            </a>
            <button className="auth-secondary" onClick={() => window.print()}>
              <Printer size={16} />
              Print profile
            </button>
          </div>
          {subtab === "profile" ? (
            <RegisterPanel title="Institution profile">
              <SourceFields institution={record} />
            </RegisterPanel>
          ) : (
            <RegisterPanel
              title={subtab === "assets" ? "Asset register" : "Follow-ups & source remarks"}
            >
              <p>
                {subtab === "assets"
                  ? "An itemized asset list was not supplied in the uploaded government files."
                  : figure(src["deoRemark"] ?? src["remarks"] ?? src["functionalRemarks"])}
              </p>
              <p className="live-source-note">
                Use Complaints to record and track new institution issues.
              </p>
              <a className="live-text-link" href="/?view=complaints">
                Open complaints
                <ArrowUpRight size={16} />
              </a>
            </RegisterPanel>
          )}
        </>
      ) : tab === "patients" || tab === "billing" ? (
        <RegisterPanel title={tab === "patients" ? "Patient services" : "Billing & revenue"}>
          <div className="reference-empty">
            <HeartPulse size={32} />
            <h3>
              {tab === "patients"
                ? "Patient totals have not been supplied"
                : "Billing records have not been supplied"}
            </h3>
            <p>
              {tab === "patients"
                ? "The uploaded register records whether services are available. It does not contain patient visits, admissions or treatment records."
                : "The uploaded files do not contain transactions, fees or revenue. No estimated amounts are shown."}
            </p>
          </div>
          {tab === "patients" && (
            <dl className="reference-fields">
              {["opd", "emergency", "labourRoom", "laboratory", "epi"].map((key) => (
                <div key={key}>
                  <dt>{sourceFieldLabel(key)}</dt>
                  <dd>
                    {src[key] === true
                      ? "Available"
                      : src[key] === false
                        ? "Not available"
                        : "Not supplied"}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </RegisterPanel>
      ) : (
        <div className="reference-two-col">
          <RegisterPanel
            title={
              tab === "doctors"
                ? "Doctor posts in the source register"
                : school
                  ? "School register"
                  : "Staffing & services"
            }
          >
            <SourceFields institution={record} />
          </RegisterPanel>
          <RegisterPanel title={school ? "Education office review" : "Staff and shift records"}>
            <p>
              {school
                ? figure(src["deoRemark"])
                : "Named staff are available in the HR register. Shift allocations were not included in the original files."}
            </p>
            <div className="reference-note">
              <BookOpen size={20} />
              <p>
                These are the original register details. Daily attendance does not overwrite
                enrollment, staffing or source remarks.
              </p>
            </div>
            <a
              className="auth-secondary"
              href={school ? `/?view=names&institution=${id}` : `/?view=staff&institution=${id}`}
            >
              {school ? "Open attendance name lists" : "Open named staff"}
              <ArrowUpRight size={16} />
            </a>
            <a className="live-text-link" href={`/?view=attendance&institution=${id}`}>
              Open daily attendance
              <ArrowUpRight size={16} />
            </a>
          </RegisterPanel>
        </div>
      )}
    </div>
  );
}
