import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock3,
  MessageSquareWarning,
  Plus,
  Search,
  History,
  ArrowRight,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { AccessContext } from "@/lib/auth/contracts";
import { institutionSchema, pageSchema } from "@/lib/workspace/contracts";
import {
  complaintSchema,
  complaintLabels,
  complaintState,
  complaintCategories,
  complaintHistorySchema,
  createComplaintSchema,
  updateComplaintSchema,
  type Complaint,
} from "@/lib/workspace/complaints";
import { InstitutionPicker } from "./attendance";
async function api(path: string, input?: unknown) {
  const r = await fetch("/api/workspace/" + path, {
    method: input === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: input === undefined ? {} : { "content-type": "application/json" },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const v = await r.json().catch(() => null);
  if (!r.ok)
    throw new Error(v?.message ?? "Could not load or save this complaint. Please try again.");
  return v;
}
const time = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value)) + " PKT";
function ComplaintBadge({ state }: { state: Complaint["state"] }) {
  const Icon =
    state === "resolved" ? CheckCircle2 : state === "in_progress" ? Clock3 : MessageSquareWarning;
  return (
    <span
      className={`att-status ${state === "resolved" ? "att-present" : state === "in_progress" ? "att-late" : "att-leave"}`}
    >
      <Icon size={16} />
      {complaintLabels[state]}
    </span>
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
      <span>
        {total.toLocaleString("en-GB")} records · Page {page} of{" "}
        {Math.max(1, Math.ceil(total / 20))}
      </span>
      <div>
        <button className="auth-secondary" disabled={page === 1} onClick={() => onChange(page - 1)}>
          Previous
        </button>
        <button
          className="auth-secondary"
          disabled={page * 20 >= total}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function Loading() {
  return (
    <div className="live-loading" role="status" aria-label="Loading complaints">
      <span />
      <span />
      <span />
    </div>
  );
}
export function Complaints({ principal }: { principal: AccessContext }) {
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [success, setSuccess] = useState("");
  const qc = useQueryClient();
  const canCreate = principal.memberships.some((m) =>
    m.permissions.includes("institutions.manage"),
  );
  const q = useQuery({
    queryKey: ["workspace", principal.user_id, "complaints", search, state, page],
    queryFn: async () =>
      pageSchema(complaintSchema).parse(
        await api(
          "complaints?" +
            new URLSearchParams({ search, page: String(page), ...(state ? { state } : {}) }),
        ),
      ),
    refetchInterval: 30000,
    retry: 1,
  });
  const refresh = () =>
    void qc.invalidateQueries({ queryKey: ["workspace", principal.user_id, "complaints"] });
  return (
    <div className="att-stack">
      {success && (
        <div className="att-notice att-success" role="status">
          <CheckCircle2 />
          <p>{success}</p>
        </div>
      )}
      <section className="panel">
        <div className="live-toolbar">
          <label className="att-search">
            <Search size={18} />
            <input
              aria-label="Search complaints"
              placeholder="Find a complaint, institution or owner"
              value={search}
              maxLength={100}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="att-field">
            Status
            <select
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All complaints</option>
              {complaintState.options.map((s) => (
                <option key={s} value={s}>
                  {complaintLabels[s]}
                </option>
              ))}
            </select>
          </label>
          {canCreate && (
            <button className="auth-primary" onClick={() => setAdding(true)}>
              <Plus size={18} />
              New complaint
            </button>
          )}
        </div>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <div className="att-empty" role="alert">
            <p>{q.error.message}</p>
            <button className="auth-secondary" onClick={() => void q.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <>
            {q.data.rows.length ? (
              <div className="account-ledger-wrap">
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Complaint</th>
                      <th>Institution</th>
                      <th>Priority / owner</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.data.rows.map((c) => (
                      <tr key={c.id}>
                        <td data-label="Complaint">
                          <button className="live-record-link" onClick={() => setSelected(c)}>
                            {c.title}
                          </button>
                          <small>
                            {c.category} · {time(c.created_at)}
                          </small>
                        </td>
                        <td data-label="Institution">
                          {c.institution_name}
                          <small>{c.kind === "school" ? "School" : "Health facility"}</small>
                        </td>
                        <td data-label="Priority / owner">
                          {c.priority}
                          <small>{c.owner ?? "Not assigned yet"}</small>
                        </td>
                        <td data-label="Status">
                          <ComplaintBadge state={c.state} />
                        </td>
                        <td data-label="Action">
                          <button className="live-row-button" onClick={() => setSelected(c)}>
                            View complaint
                            <ArrowRight size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="att-empty">
                <MessageSquareWarning size={34} />
                <h2>{search || state ? "No matching complaints" : "No complaints recorded yet"}</h2>
                <p>
                  {search || state
                    ? "Try another search or status."
                    : "Complaints for your assigned institutions will appear here. Original register remarks remain in each institution’s details."}
                </p>
                {canCreate && (
                  <button className="auth-primary" onClick={() => setAdding(true)}>
                    <Plus size={18} />
                    Record a complaint
                  </button>
                )}
              </div>
            )}
            <Pages page={page} total={q.data.total} onChange={setPage} />
          </>
        )}
      </section>
      {adding && (
        <NewComplaint
          principal={principal}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            setSuccess("Complaint recorded. You can track its progress here.");
            refresh();
          }}
        />
      )}
      {selected && (
        <ComplaintDetail
          principal={principal}
          complaint={selected}
          onClose={() => setSelected(null)}
          onSaved={(value) => {
            setSelected(value);
            setSuccess("Complaint updated. Its earlier versions remain in history.");
            refresh();
          }}
        />
      )}
    </div>
  );
}
function NewComplaint({
  principal,
  onClose,
  onSaved,
}: {
  principal: AccessContext;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [institution, setInstitution] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<(typeof complaintCategories)[number]>("Facilities");
  const [priority, setPriority] = useState<"Normal" | "High" | "Urgent">("Normal");
  const [owner, setOwner] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef("");
  const selected = useQuery({
    queryKey: ["workspace", principal.user_id, "complaint-institution", institution],
    queryFn: async () => institutionSchema.parse(await api("institution?id=" + institution)),
    enabled: !!institution,
    retry: 1,
  });
  const valid = selected.isSuccess && title.trim().length >= 3 && description.trim().length >= 10;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      request.current ||= crypto.randomUUID();
      await api(
        "complaint",
        createComplaintSchema.parse({
          institution_id: institution,
          title,
          description,
          category,
          priority,
          owner: owner.trim() || null,
          reason: "Register institution complaint",
          request_id: request.current,
        }),
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the complaint.");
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
        <DialogTitle>
          {review ? "Check this complaint" : "Record an institution complaint"}
        </DialogTitle>
        <DialogDescription>
          {review
            ? "Check the institution and details before saving."
            : "Choose an institution assigned to you and explain the issue clearly."}
        </DialogDescription>
        {!institution ? (
          <InstitutionPicker principal={principal} onSelect={setInstitution} />
        ) : selected.isPending ? (
          <Loading />
        ) : selected.isError ? (
          <div role="alert">
            {selected.error.message}
            <button className="auth-secondary" onClick={() => setInstitution("")}>
              Choose another institution
            </button>
          </div>
        ) : (
          <>
            <div className="operations-selected">
              <strong>{selected.data.name}</strong>
              {!review && (
                <button className="live-text-link" onClick={() => setInstitution("")}>
                  Change institution
                </button>
              )}
            </div>
            {review ? (
              <div className="att-stack">
                <h3>{title}</h3>
                <p>
                  {category} · {priority} priority · {owner || "Owner not assigned"}
                </p>
                <p className="operations-description">{description}</p>
              </div>
            ) : (
              <div className="att-stack">
                <label className="att-field">
                  Complaint title
                  <input
                    value={title}
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What needs attention?"
                    required
                  />
                </label>
                <div className="att-filter-row">
                  <label className="att-field">
                    Category
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as typeof category)}
                    >
                      {complaintCategories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="att-field">
                    Priority
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as typeof priority)}
                    >
                      <option>Normal</option>
                      <option>High</option>
                      <option>Urgent</option>
                    </select>
                  </label>
                </div>
                <label className="att-field">
                  Details
                  <textarea
                    value={description}
                    maxLength={4000}
                    minLength={10}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Explain what happened and what help is needed"
                    rows={5}
                    required
                  />
                </label>
                <label className="att-field">
                  Responsible person / office (optional)
                  <input value={owner} maxLength={200} onChange={(e) => setOwner(e.target.value)} />
                </label>
              </div>
            )}
          </>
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
            {review ? "Edit details" : "Cancel"}
          </button>
          <button
            className="auth-primary"
            disabled={busy || !valid}
            onClick={() => (review ? void save() : setReview(true))}
          >
            {busy ? "Saving…" : review ? "Confirm & record" : "Review complaint"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
function ComplaintDetail({
  principal,
  complaint: c,
  onClose,
  onSaved,
}: {
  principal: AccessContext;
  complaint: Complaint;
  onClose: () => void;
  onSaved: (c: Complaint) => void;
}) {
  const [state, setState] = useState(c.state);
  const [owner, setOwner] = useState(c.owner ?? "");
  const [resolution, setResolution] = useState(c.resolution);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const request = useRef("");
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["workspace", principal.user_id, "complaint-history", c.id, c.version, page],
    queryFn: async () =>
      complaintHistorySchema.parse(await api(`complaint-history?id=${c.id}&page=${page}`)),
    retry: 1,
  });
  const valid =
    reason.trim().length >= 8 && (state !== "resolved" || resolution.trim().length >= 10);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      request.current ||= crypto.randomUUID();
      const next = complaintSchema.parse(
        await api(
          "complaint-update",
          updateComplaintSchema.parse({
            complaint_id: c.id,
            expected_version: c.version,
            state,
            owner: owner.trim() || null,
            resolution,
            reason,
            request_id: request.current,
          }),
        ),
      );
      onSaved(next);
      setReview(false);
      setReason("");
      request.current = "";
      await qc.invalidateQueries({
        queryKey: ["workspace", principal.user_id, "complaint-history", c.id],
      });
    } catch (e) {
      setError((e as Error).message);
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
        <DialogTitle>{c.title}</DialogTitle>
        <DialogDescription>
          {c.institution_name} · {c.category} · {c.priority} priority
        </DialogDescription>
        <ComplaintBadge state={c.state} />
        <p className="operations-description">{c.description}</p>
        <p>
          Created {time(c.created_at)} · Updated {time(c.updated_at)}
        </p>
        {c.resolution && (
          <div className="att-note">
            <strong>Resolution:</strong> {c.resolution}
          </div>
        )}
        {c.can_manage && (
          <section className="operations-update">
            <h3>Update progress</h3>
            {review ? (
              <div className="att-stack">
                <p>
                  <strong>
                    {complaintLabels[c.state]} → {complaintLabels[state]}
                  </strong>
                </p>
                <p>Responsible: {owner || "Not assigned"}</p>
                <p>{resolution}</p>
                <p>Reason: {reason}</p>
              </div>
            ) : (
              <div className="att-stack">
                <label className="att-field">
                  Status
                  <select value={state} onChange={(e) => setState(e.target.value as typeof state)}>
                    {complaintState.options.map((s) => (
                      <option key={s} value={s}>
                        {complaintLabels[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="att-field">
                  Responsible person / office
                  <input value={owner} maxLength={200} onChange={(e) => setOwner(e.target.value)} />
                </label>
                <label className="att-field">
                  Resolution / action taken{state === "resolved" ? " (required)" : " (optional)"}
                  <textarea
                    value={resolution}
                    maxLength={2000}
                    onChange={(e) => setResolution(e.target.value)}
                    placeholder="Explain what was done to address the complaint"
                  />
                </label>
                <label className="att-field">
                  Why are you making this update? (required)
                  <textarea
                    value={reason}
                    maxLength={500}
                    minLength={8}
                    onChange={(e) => setReason(e.target.value)}
                    required
                  />
                </label>
              </div>
            )}
            {error && (
              <p className="att-error" role="alert">
                {error}
              </p>
            )}
            <div className="att-dialog-actions">
              {review && (
                <button className="auth-secondary" disabled={busy} onClick={() => setReview(false)}>
                  Go back
                </button>
              )}
              <button
                className="auth-primary"
                disabled={busy || !valid}
                onClick={() => (review ? void save() : setReview(true))}
              >
                {busy ? "Saving…" : review ? "Confirm update" : "Review update"}
              </button>
            </div>
          </section>
        )}
        <h3 className="operations-history-title">
          <History size={18} />
          Complaint history
        </h3>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <div role="alert">
            {q.error.message}
            <button className="auth-secondary" onClick={() => void q.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="att-review-list">
              {q.data.rows.map((r) => (
                <div key={r.version}>
                  <strong>
                    Version {r.version} ·{" "}
                    {r.before_state ? complaintLabels[r.before_state] + " → " : ""}
                    {complaintLabels[r.after_state]}
                  </strong>
                  <p>{r.reason}</p>
                  {r.resolution && <p>{r.resolution}</p>}
                  <small>
                    {r.actor_name} · {time(r.recorded_at)}
                  </small>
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
