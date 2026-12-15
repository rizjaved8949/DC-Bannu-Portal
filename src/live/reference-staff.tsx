import { sourceFieldLabel, sourceFieldValue } from "@/lib/workspace/source-fields";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Download, Search, Users } from "lucide-react";
import type { AccessContext } from "@/lib/auth/contracts";
import {
  registerApi,
  registerPageSchema,
  staffRegisterSchema,
  exportRegister,
  type GroupedStaffMember,
} from "@/lib/workspace/register";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { KpiTile } from "@/components/dcms/kpi-tile";
import {
  figure,
  RegisterFailure,
  RegisterLoading,
  RegisterPages,
  RegisterPanel,
} from "./reference-register";
import { AttendanceWorkspace } from "./attendance";

export function ReferenceStaff({
  principal,
  institution,
  onDirty,
}: {
  principal: AccessContext;
  institution?: string | undefined;
  onDirty: (value: boolean) => void;
}) {
  const [tab, setTab] = useState("directory");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [area, setArea] = useState({ sub_division: "", tehsil: "" });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState<GroupedStaffMember | null>(null);
  const district = principal.memberships.some(
    (m) => m.tenant_kind === "district" && m.permissions.includes("personnel.read"),
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: [
      "workspace",
      principal.user_id,
      "reference-staff",
      tab,
      term,
      institution,
      page,
      size,
      area,
    ],
    queryFn: async () =>
      staffRegisterSchema.parse(
        await registerApi(
          "staff-register?" +
            new URLSearchParams({
              search: term,
              match: tab === "unmatched" ? "unmatched" : "all",
              institution: institution ?? "",
              page: String(page),
              size: String(size),
              ...area,
            }),
        ),
      ),
    enabled: ["directory", "unmatched"].includes(tab),
    retry: 1,
  });
  const facets = useQuery({
    queryKey: ["workspace", principal.user_id, "staff-area-options", area.sub_division],
    queryFn: async () =>
      registerPageSchema.parse(
        await registerApi(
          "register?" +
            new URLSearchParams({ kind: "hospital", sub_division: area.sub_division, size: "10" }),
        ),
      ),
    enabled: ["directory", "unmatched"].includes(tab),
    retry: 1,
  });
  function changeTab(next: string) {
    setTab(next);
    setPage(1);
  }
  const changing = term !== search;
  return (
    <div className="att-stack reference-staff">
      <nav className="att-tabs" aria-label="HR register sections">
        {[
          ["directory", "Directory"],
          ["posts", "Posts and vacancies"],
          ["exceptions", "Absence and leave records"],
          ...(district ? [["unmatched", "HR rows without a register match"]] : []),
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? "is-active" : ""}
            onClick={() => changeTab(key ?? "directory")}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "posts" ? (
        <PostRegister principal={principal} />
      ) : tab === "exceptions" ? (
        <>
          <div className="att-notice">
            Daily records show the saved absence and leave totals. Open a day for named attendance.
            The original HR return does not contain daily attendance.
          </div>
          <AttendanceWorkspace
            principal={principal}
            institution={institution}
            view="history"
            onDirty={onDirty}
          />
        </>
      ) : (
        <>
          <section className="panel reference-hero">
            <div className="reference-hero-icon">
              <Users size={28} />
            </div>
            <div>
              <p className="page-eyebrow">Human resources</p>
              <h2>
                {tab === "unmatched"
                  ? "Every source row stays on record."
                  : "People behind public services."}
              </h2>
              <p>
                {tab === "unmatched"
                  ? "Original HR names without a verified institution match. Visible to the DC only."
                  : "Named health staff from the original government HR return."}
              </p>
            </div>
            <div className="reference-hero-count">
              <strong className="num">
                {query.data && !changing ? figure(query.data.total) : "—"}
              </strong>
              <span>distinct source profiles</span>
            </div>
          </section>
          {query.data && !changing && (
            <div className="reference-kpis">
              <KpiTile
                label="Original source rows"
                value={figure(query.data.source_total)}
                sub="Rows matching the current search and filters"
                tone="sent"
              />
              <KpiTile
                label="Linked source profiles"
                value={figure(query.data.linked)}
                sub="Matching profiles with a verified institution link"
                tone="verified"
              />
              {district && (
                <KpiTile
                  label="Awaiting a source match"
                  value={figure(query.data.unmatched)}
                  sub="Preserved without guessing an institution"
                  tone="pending"
                />
              )}
            </div>
          )}
          {query.data && !changing && query.data.repeated_rows > 0 && (
            <div className="att-notice">
              {query.data.repeated_rows} repeated source row
              {query.data.repeated_rows === 1 ? " is" : "s are"} grouped with identical details.
              Open a profile to see all original source rows. Matching names alone are kept
              separate.
            </div>
          )}
          <section className="panel reference-table-panel">
            <header>
              <label className="reference-filter">
                Sub-division
                <select
                  value={area.sub_division}
                  onChange={(e) => {
                    setArea({ sub_division: e.target.value, tehsil: "" });
                    setPage(1);
                  }}
                >
                  <option value="">All</option>
                  {facets.data?.facets.sub_division.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="reference-filter">
                Tehsil
                <select
                  value={area.tehsil}
                  onChange={(e) => {
                    setArea({ ...area, tehsil: e.target.value });
                    setPage(1);
                  }}
                >
                  <option value="">All</option>
                  {facets.data?.facets.tehsil.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="account-search">
                <Search size={16} />
                <input
                  aria-label="Search health staff"
                  placeholder="Name, designation, contact or institution"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  maxLength={100}
                />
              </label>
              <button
                className="auth-secondary"
                disabled={!query.data?.rows.length}
                onClick={() =>
                  exportRegister(
                    "health-staff-page",
                    [
                      "Name",
                      "Designation",
                      "Institution",
                      "Tehsil",
                      "Sub-division",
                      "Contact",
                      "Reports to",
                      "Source rows",
                    ],
                    query.data!.rows.map((r) => [
                      r.name,
                      r.designation,
                      r.institution_name,
                      r.tehsil,
                      r.sub_division,
                      r.contact,
                      r.source_record["reportsTo"],
                      r.source_rows.map((copy) => copy.serial).join(", "),
                    ]),
                  )
                }
              >
                <Download size={16} />
                Export this page
              </button>
            </header>
            {query.isPending || changing ? (
              <RegisterLoading />
            ) : query.isError ? (
              <RegisterFailure error={query.error} retry={() => void query.refetch()} />
            ) : (
              <>
                {query.data.rows.length ? (
                  <div className="account-ledger-wrap">
                    <table className="ledger reference-ledger">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Designation</th>
                          <th>Posting in source</th>
                          <th>Tehsil</th>
                          <th>Sub-division</th>
                          <th>Contact</th>
                          <th>Reports to</th>
                        </tr>
                      </thead>
                      <tbody>
                        {query.data.rows.map((row) => (
                          <tr key={row.id}>
                            <td data-label="Name">
                              <button className="live-record-link" onClick={() => setSelected(row)}>
                                {row.name}
                                <ArrowUpRight size={13} />
                              </button>
                              <small>
                                HR source row{row.source_rows.length > 1 ? "s" : ""}{" "}
                                {row.source_rows.map((copy) => copy.serial).join(", ")}
                              </small>
                              {row.source_rows.length > 1 && (
                                <small>
                                  {row.source_rows.length} identical source entries · verification
                                  needed
                                </small>
                              )}
                            </td>
                            <td data-label="Designation">{figure(row.designation)}</td>
                            <td data-label="Posting in source">
                              {row.institution_id ? (
                                <a
                                  className="live-text-link"
                                  href={`/?view=health&institution=${row.institution_id}`}
                                >
                                  {figure(row.institution_name)}
                                </a>
                              ) : (
                                figure(row.source_record["sourceFacilityName"])
                              )}
                              {!row.institution_id && (
                                <small>Institution match not confirmed · DC only</small>
                              )}
                            </td>
                            <td data-label="Tehsil">{figure(row.tehsil)}</td>
                            <td data-label="Sub-division">{figure(row.sub_division)}</td>
                            <td data-label="Contact">{figure(row.contact)}</td>
                            <td data-label="Reports to">
                              {figure(row.source_record["reportsTo"])}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="live-empty">
                    <Users />
                    <h3>No named health staff in this scope</h3>
                    <p>
                      Try another search. School teachers are recorded as source totals; individual
                      names can be added in the attendance portal.
                    </p>
                  </div>
                )}
                <RegisterPages
                  page={page}
                  size={size}
                  total={query.data.total}
                  onPage={setPage}
                  onSize={setSize}
                />
              </>
            )}
            <p className="reference-table-note">
              The source provides contacts and designations. Personal numbers, BPS and daily
              attendance are not estimated.
            </p>
          </section>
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
              {figure(selected.designation)} · Original government HR record
            </DialogDescription>
            {selected.source_rows.length > 1 && (
              <div className="att-notice">
                Identical profile details appear in source rows{" "}
                {selected.source_rows.map((copy) => copy.serial).join(", ")}. They are grouped here
                for display. Confirm the employee identity before changing attendance name lists.
              </div>
            )}
            <dl className="reference-fields">
              {Object.entries(selected.source_record).map(([key, value]) => (
                <div key={key}>
                  <dt>{sourceFieldLabel(key)}</dt>
                  <dd>{sourceFieldValue(key, value)}</dd>
                </div>
              ))}
            </dl>
            {selected.institution_id && (
              <a
                className="auth-secondary"
                href={`/?view=attendance&institution=${selected.institution_id}`}
              >
                Open institution attendance
                <ArrowUpRight size={16} />
              </a>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
function PostRegister({ principal }: { principal: AccessContext }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: ["workspace", principal.user_id, "source-posts", page, size, term],
    queryFn: async () =>
      registerPageSchema.parse(
        await registerApi(
          "register?" +
            new URLSearchParams({
              kind: "hospital",
              search: term,
              page: String(page),
              size: String(size),
            }),
        ),
      ),
    retry: 1,
  });
  return (
    <div className="att-stack">
      <RegisterPanel title="Health posts & vacancies">
        <p>
          Sanctioned and filled posts from the health facility register. A vacancy is shown only
          when both source figures are supplied.
        </p>
        {query.data && (
          <div className="reference-kpis">
            {query.data.snapshot.posts.map((post) => (
              <KpiTile
                key={post.name}
                label={`${post.name} · known vacancies`}
                value={figure(post.vacancies)}
                sub={`${figure(post.filled)} filled / ${figure(post.sanctioned)} sanctioned · ${post.known} paired source rows`}
                tone="pending"
              />
            ))}
          </div>
        )}
      </RegisterPanel>
      <section className="panel reference-table-panel">
        <header>
          <h2>Posts by facility</h2>
          <label className="account-search">
            <Search size={16} />
            <input
              aria-label="Search facility posts"
              value={search}
              maxLength={100}
              placeholder="Find a health facility"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </header>
        {query.isPending ? (
          <RegisterLoading />
        ) : query.isError ? (
          <RegisterFailure error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <div className="account-ledger-wrap">
              <table className="ledger reference-ledger">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Tehsil</th>
                    <th>Post group</th>
                    <th className="num">Sanctioned</th>
                    <th className="num">Filled</th>
                    <th className="num">Vacant</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.flatMap((row) =>
                    ["doctors", "paramedics", "support"].map((role) => {
                      const s = row.source_record?.[role + "Sanctioned"],
                        f = row.source_record?.[role + "Filled"];
                      return (
                        <tr key={row.id + role}>
                          <td data-label="Facility">
                            <a
                              className="live-record-link"
                              href={`/?view=health&institution=${row.id}`}
                            >
                              {row.name}
                            </a>
                          </td>
                          <td data-label="Tehsil">{figure(row.tehsil)}</td>
                          <td data-label="Post group" className="capitalize">
                            {role}
                          </td>
                          <td data-label="Sanctioned" className="num">
                            {figure(s)}
                          </td>
                          <td data-label="Filled" className="num">
                            {figure(f)}
                          </td>
                          <td data-label="Vacant" className="num">
                            {figure(
                              typeof s === "number" && typeof f === "number"
                                ? Math.max(0, s - f)
                                : null,
                            )}
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
            <RegisterPages
              page={page}
              size={size}
              total={query.data.total}
              onPage={setPage}
              onSize={setSize}
            />
          </>
        )}
      </section>
    </div>
  );
}
