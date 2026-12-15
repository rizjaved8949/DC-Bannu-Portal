import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  GraduationCap,
  HeartPulse,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { z } from "zod";
import type { AccessContext } from "@/lib/auth/contracts";
import type { summarySchema } from "@/lib/workspace/contracts";
import {
  registerApi,
  registerFiltersSchema,
  registerPageSchema,
  type RegisterSnapshot,
} from "@/lib/workspace/register";
import { KpiTile } from "@/components/dcms/kpi-tile";
import {
  figure,
  RegisterFailure,
  RegisterFiltersBar,
  RegisterLoading,
  RegisterPanel,
} from "./reference-register";

export function RegisterCharts({ snapshot }: { snapshot: RegisterSnapshot }) {
  function groups(dimension: "tehsil" | "category") {
    const rows = snapshot.groups
      .filter((g) => g.dimension === dimension)
      .sort((a, b) => b.total - a.total);
    return rows.length ? (
      rows.map((row) => (
        <div className="reference-chart-row" key={row.name}>
          <div>
            <span>{row.name}</span>
            <strong className="num">{figure(row.total)}</strong>
          </div>
          <progress
            aria-label={`${row.name} institutions`}
            value={row.total}
            max={Math.max(1, ...rows.map((r) => r.total))}
          />
        </div>
      ))
    ) : (
      <p className="live-muted">No source records in this view.</p>
    );
  }
  return (
    <div className="reference-two-col reference-charts">
      <div className="reference-chart-column">
        <RegisterPanel title="Institutions by tehsil" aside={<MapPin size={17} />}>
          {groups("tehsil")}
        </RegisterPanel>
        <RegisterPanel title="Health posts & vacancies" aside={<Users size={17} />}>
          <p className="live-source-note">
            Only source rows with both sanctioned and filled figures are included. Unknown posts are
            not counted as vacant.
          </p>
          {snapshot.posts.length ? (
            snapshot.posts.map((post) => (
              <div className="reference-post" key={post.name}>
                <div>
                  <strong>{post.name}</strong>
                  <span>
                    {figure(post.filled)} filled / {figure(post.sanctioned)} sanctioned
                  </span>
                </div>
                <progress
                  aria-label={`${post.name} filled posts`}
                  value={post.filled ?? 0}
                  max={Math.max(1, post.sanctioned ?? 0)}
                />
                <small>
                  {figure(post.vacancies)} known vacant posts · {post.known} facilities with paired
                  figures
                </small>
              </div>
            ))
          ) : (
            <p>No health staffing figures in this view.</p>
          )}
        </RegisterPanel>
      </div>
      <div className="reference-chart-column">
        <RegisterPanel title="School levels & health categories" aside={<Building2 size={17} />}>
          <div className="reference-category-groups">{groups("category")}</div>
        </RegisterPanel>
        <RegisterPanel title="Services in the health register" aside={<HeartPulse size={17} />}>
          <div className="reference-service-list">
            {snapshot.services.length ? (
              snapshot.services.map((service) => (
                <div key={service.name}>
                  <span>{service.name}</span>
                  <strong className="num">{figure(service.available)}</strong>
                  <small>
                    available · {service.unavailable} unavailable · {service.unknown} not supplied
                  </small>
                </div>
              ))
            ) : (
              <p>No health service figures in this view.</p>
            )}
          </div>
          <p className="live-source-note">
            Service availability is from the source register. It is not a daily patient count.
          </p>
        </RegisterPanel>
      </div>
    </div>
  );
}

/** Reference layout, using only authorized government source figures. */
export function DistrictDashboard({
  summary,
  principal,
  incoming,
}: {
  summary: z.infer<typeof summarySchema>;
  principal: AccessContext;
  incoming?: ReactNode;
}) {
  const district = principal.memberships.some((m) => m.tenant_kind === "district");
  const office = principal.memberships.some((m) => m.tenant_kind === "office");
  const [filters, setFilters] = useState(() => registerFiltersSchema.parse({}));
  const [applied, setApplied] = useState(filters);
  useEffect(() => {
    const timer = setTimeout(() => setApplied(filters), 250);
    return () => clearTimeout(timer);
  }, [filters]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "reference-overview", applied],
    queryFn: async () =>
      registerPageSchema.parse(
        await registerApi("register?" + new URLSearchParams({ ...applied, size: "10" })),
      ),
    retry: 1,
  });
  const toolbar = (
    <RegisterFiltersBar filters={filters} facets={query.data?.facets} onChange={setFilters}>
      <label className="reference-filter">
        Department
        <select
          value={filters.kind}
          onChange={(e) =>
            setFilters(
              registerFiltersSchema.parse({ ...filters, kind: e.target.value, category: "" }),
            )
          }
        >
          <option value="all">All departments</option>
          <option value="school">Education</option>
          <option value="hospital">Health</option>
        </select>
      </label>
    </RegisterFiltersBar>
  );
  const changing = JSON.stringify(filters) !== JSON.stringify(applied);
  if (query.isPending || changing)
    return (
      <div className="reference-overview">
        {toolbar}
        <RegisterLoading />
      </div>
    );
  if (query.isError)
    return (
      <div className="reference-overview">
        {toolbar}
        <RegisterFailure error={query.error} retry={() => void query.refetch()} />
      </div>
    );
  const s = query.data.snapshot;
  const { total, functional, schools, hospitals, students, teachers } = s;
  const percent = total ? Math.round((functional / total) * 100) : 0;
  const filtered =
    Object.entries(applied).some(
      ([key, value]) => !["sort", "kind"].includes(key) && value !== "",
    ) || applied.kind !== "all";
  return (
    <div className="reference-overview">
      {toolbar}
      <div className="reference-overview-top">
        <section className="panel reference-board">
          <header>
            <div>
              <p className="page-eyebrow">Original government registers</p>
              <h2>
                {district
                  ? "Your district at a glance"
                  : office
                    ? "Your assigned institutions at a glance"
                    : "Your institution at a glance"}
              </h2>
            </div>
            <span className="source-status source-functional">
              <ShieldCheck size={14} />
              Source records preserved
            </span>
          </header>
          <div className="reference-board-main">
            <div className="reference-ring">
              <svg
                viewBox="0 0 120 120"
                role="img"
                aria-label={`${percent}% recorded as functional`}
              >
                <circle className="ring-track" cx="60" cy="60" r="51" />
                <circle
                  className="ring-value"
                  cx="60"
                  cy="60"
                  r="51"
                  strokeDasharray={`${percent * 3.2044} 320.44`}
                />
              </svg>
              <div>
                <strong className="num">{percent}%</strong>
                <span>functional</span>
              </div>
            </div>
            <div>
              <h3>
                <strong className="num">{figure(total)}</strong> institutions on the register
              </h3>
              <p>
                {figure(functional)} are recorded as functional in the uploaded government files.
              </p>
              <p className="live-source-note">
                This shows the original register status. For who attended today, open the separate
                Attendance dashboard.
              </p>
            </div>
          </div>
          <div className="reference-status-grid">
            <div data-tone="verified">
              <span>✓ Functional</span>
              <strong className="num">{figure(functional)}</strong>
            </div>
            <div data-tone="pending">
              <span>! Non-functional</span>
              <strong className="num">{s ? figure(s.nonfunctional) : "—"}</strong>
            </div>
            <div data-tone="problem">
              <span>× Closed</span>
              <strong className="num">{s ? figure(s.closed) : "—"}</strong>
            </div>
          </div>
          <details className="reference-explanation">
            <summary>What do these numbers mean?</summary>
            <p>
              Each school or health facility is counted once. Functional, non-functional and closed
              are the statuses recorded in the government files. They do not mean an attendance
              report was sent or missed today. Filters change the register figures on this
              dashboard.
            </p>
          </details>
          <footer>
            <a className="live-text-link" href="/?view=records">
              <BookOpen size={16} />
              Browse uploaded records
              <ArrowUpRight size={15} />
            </a>
            <a className="live-text-link" href="/?view=attendance-dashboard">
              View today’s attendance
              <ArrowUpRight size={15} />
            </a>
          </footer>
        </section>
        <section className="panel reference-activity">
          <header>
            <h2>Reports & daily work</h2>
            <span className="reference-live-dot">Separate from source data</span>
          </header>
          <div className="reference-activity-lead">
            <div className="reference-hero-icon">
              <BookOpen size={24} />
            </div>
            <h3>
              The register tells you what exists.
              <br />
              Attendance tells you who is here.
            </h3>
            <p>
              Keep the original district information in view, then open daily submissions when you
              need them.
            </p>
            <a className="auth-primary" href="/?view=inbox">
              Open reports inbox
              <ArrowUpRight size={16} />
            </a>
          </div>
          <div className="reference-activity-links">
            <a href="/?view=review">
              Review queue
              <ArrowUpRight size={15} />
            </a>
            <a href="/?view=complaints">
              Institution issues
              <ArrowUpRight size={15} />
            </a>
            <a href="/?view=reports">
              Earlier saved totals
              <ArrowUpRight size={15} />
            </a>
          </div>
        </section>
      </div>
      <section className="panel reference-register-banner">
        <div>
          <p>
            <Building2 size={16} />
            District register{filtered ? " · filtered view" : ""}
          </p>
          <strong className="num">{figure(total)}</strong>
          <span>registered institutions</span>
          <small>
            One original record for every school and health facility in your assigned scope.
          </small>
        </div>
        <a href="/?view=schools">
          <GraduationCap />
          <strong className="num">{figure(schools)}</strong>
          <span>Government schools</span>
          <small>Enrollment, staffing and school details</small>
        </a>
        <a href="/?view=health">
          <HeartPulse />
          <strong className="num">{figure(hospitals)}</strong>
          <span>Public health facilities</span>
          <small>Services, posts and operational status</small>
        </a>
        <a href="/?view=staff">
          <Users />
          <strong className="num">{figure(s.staff_profiles)}</strong>
          <span>Linked HR profiles</span>
          <small>Linked to the institutions in this filtered view</small>
        </a>
      </section>
      <div className="reference-kpis">
        {[
          ...(schools > 0
            ? [
                [
                  "Students enrolled",
                  students,
                  "Source enrollment totals for the selected schools",
                  "sent",
                  "students",
                ],
                [
                  "Teachers on the register",
                  teachers,
                  "Source teacher totals for the selected schools",
                  "neutral",
                  "schools",
                ],
              ]
            : []),
          ...(hospitals > 0
            ? [
                [
                  "Known vacant health posts",
                  s.posts.some((p) => p.known > 0)
                    ? s.posts.reduce((total, p) => total + (p.vacancies ?? 0), 0)
                    : null,
                  "Only posts with both source figures supplied",
                  "pending",
                  "staff",
                ],
              ]
            : []),
        ].map(([label, value, sub, tone, href]) => (
          <a key={String(label)} href={`/?view=${href}`}>
            <KpiTile
              label={String(label)}
              value={figure(value)}
              sub={String(sub)}
              tone={tone as "neutral" | "sent" | "verified" | "pending"}
            />
          </a>
        ))}
      </div>
      <div className="reference-two-col">
        {schools > 0 && (
          <RegisterPanel title="School register completeness" aside={<GraduationCap size={18} />}>
            <div className="reference-snapshot" data-dept="edu">
              {[
                ["Schools with enrollment figures", s.student_records],
                ["Enrollment not supplied", schools - s.student_records],
                ["Schools with teacher figures", s.teacher_records],
                ["Teacher figures not supplied", schools - s.teacher_records],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <strong className="num">{figure(value)}</strong>
                </div>
              ))}
            </div>
          </RegisterPanel>
        )}
        {hospitals > 0 && (
          <RegisterPanel title="Health register completeness" aside={<HeartPulse size={18} />}>
            <div className="reference-snapshot" data-dept="health">
              {[
                [
                  "Facilities with doctor post figures",
                  s.posts.find((p) => p.name === "Doctors")?.known ?? 0,
                ],
                [
                  "Facilities with outpatient service figures",
                  (s.services.find((p) => p.name === "Outpatient")?.available ?? 0) +
                    (s.services.find((p) => p.name === "Outpatient")?.unavailable ?? 0),
                ],
                ["Linked HR source rows", s.staff_source_rows],
                ["Identical HR rows grouped", s.repeated_staff_rows],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <strong className="num">{figure(value)}</strong>
                </div>
              ))}
            </div>
            <p className="live-source-note">
              HR profiles group identical source details. Each original row remains available in
              Staff for verification.
            </p>
          </RegisterPanel>
        )}
      </div>
      <RegisterPanel title="Budget & expenditure">
        <div className="reference-snapshot reference-budget">
          {["Budget allocation", "Expenditure", "Revenue collected"].map((label) => (
            <div key={label}>
              <span>{label}</span>
              <strong>Not supplied</strong>
            </div>
          ))}
        </div>
        <p className="live-source-note">
          The uploaded school and health registers do not contain financial records. No estimated
          budget or revenue is shown.
        </p>
      </RegisterPanel>
      <>
        <RegisterPanel title="Institutions by area" aside={<MapPin size={18} />}>
          <div className="reference-area-grid">
            {query.data.snapshot.groups
              .filter((g) => g.dimension === "sub_division")
              .map((area) => (
                <div key={area.name}>
                  <span>{area.name}</span>
                  <strong className="num">{figure(area.total)}</strong>
                  <progress
                    aria-label={`${area.name} registered institutions`}
                    value={area.total}
                    max={Math.max(1, total)}
                  />
                </div>
              ))}
          </div>
        </RegisterPanel>
        <RegisterCharts snapshot={query.data.snapshot} />
      </>
      {!filtered && incoming}
      <div className="reference-quick-links">
        {[
          ["schools", "Schools", GraduationCap],
          ["health", "Health facilities", HeartPulse],
          ["staff", "Staff register", Users],
          ["attendance-dashboard", "Attendance portal", ShieldCheck],
        ].map(([href, label, Icon]) => {
          const Glyph = Icon as typeof Users;
          return (
            <a className="panel" key={String(href)} href={`/?view=${href}`}>
              <Glyph size={20} />
              <span>{String(label)}</span>
              <ArrowUpRight size={17} />
            </a>
          );
        })}
      </div>
    </div>
  );
}
