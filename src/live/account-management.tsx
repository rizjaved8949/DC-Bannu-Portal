import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, KeyRound, RefreshCw, Search, ShieldCheck, UserPlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AccessContext } from "@/lib/auth/contracts";
import {
  directorySchema,
  oneTimeCredentialSchema,
  type ManagedTenant,
  type OneTimeCredential,
} from "@/lib/admin/contracts";
import { isDistrictAccountManager } from "@/lib/admin/permissions";

async function api(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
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
        : "The request could not be completed. Please try again.",
    );
  return data;
}
type Action = "create" | "reset" | "status" | "assign";
type Selection = { tenant: ManagedTenant; action: Action; requestId: string };

export function AccountManagement({ principal }: { principal: AccessContext }) {
  const districtManager = isDistrictAccountManager(principal);
  const [kind, setKind] = useState<"office" | "school" | "hospital">(
    districtManager ? "office" : "school",
  );
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const queryClient = useQueryClient();
  const directory = useQuery({
    queryKey: ["managed-tenants", principal.user_id, kind, search, page],
    queryFn: async () =>
      directorySchema.parse(
        await api(
          `/api/admin/tenants?${new URLSearchParams({ kind, search, page: String(page) })}`,
        ),
      ),
    retry: false,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["managed-tenants", principal.user_id] });
  const select = (tenant: ManagedTenant, action: Action) =>
    setSelection({ tenant, action, requestId: crypto.randomUUID() });
  return (
    <section className="account-management" aria-labelledby="accounts-title">
      <div className="account-section-heading">
        <div>
          <h2 id="accounts-title">Accounts and institutions</h2>
          <p>
            {districtManager
              ? "Create offices, assign institutions and manage their logins."
              : "Create and manage logins only for institutions assigned to your office."}
          </p>
        </div>
        <ShieldCheck className="size-6 text-kurram" aria-hidden />
      </div>
      {districtManager && (
        <div className="account-setup-grid">
          <CreateOffice principal={principal} onSaved={refresh} />
        </div>
      )}
      <section className="panel account-directory" aria-label="Institution account directory">
        <div className="account-directory-toolbar">
          <div className="account-category-buttons" role="group" aria-label="Institution type">
            {(districtManager
              ? (["office", "school", "hospital"] as const)
              : (["school", "hospital"] as const)
            ).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setPage(1);
                  setSearch("");
                  setSearchInput("");
                }}
              >
                {{ office: "Offices", school: "Schools", hospital: "Hospitals" }[value]}
              </button>
            ))}
          </div>
          <label className="account-search">
            <Search className="size-4" aria-hidden />
            <input
              aria-label="Search institutions"
              placeholder="Search name, code or username"
              value={searchInput}
              maxLength={100}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </label>
        </div>
        {directory.isPending ? (
          <div className="account-loading" role="status">
            Loading your assigned institutions…
          </div>
        ) : directory.isError ? (
          <div className="auth-notice">
            <div>
              <strong>The directory could not load</strong>
              <p>{directory.error.message}</p>
              <button
                className="auth-secondary"
                type="button"
                onClick={() => void directory.refetch()}
              >
                <RefreshCw className="size-4" />
                Retry
              </button>
            </div>
          </div>
        ) : (
          <>
            {!directory.data.rows.length ? (
              <div className="account-empty">
                <Building2 className="size-8" aria-hidden />
                <h3>No institutions found</h3>
                <p>
                  {search
                    ? "Try a different name or code."
                    : districtManager
                      ? "No matching records are available. Try another search."
                      : "Ask the Deputy Commissioner to assign institutions to this office."}
                </p>
              </div>
            ) : (
              <div className="account-ledger-wrap">
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Institution</th>
                      <th>Gender / area</th>
                      <th>Login</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directory.data.rows.map((tenant) => (
                      <tr key={tenant.id}>
                        <td data-label="Institution">
                          <strong>{tenant.name}</strong>
                          <small>
                            {tenant.code ?? "Code not stated"}
                            {tenant.office_name ? ` · ${tenant.office_name}` : ""}
                          </small>
                        </td>
                        <td data-label="Gender / area">
                          {tenant.section === "Male" || tenant.section === "Female"
                            ? tenant.section
                            : "Not recorded"}
                          <small>
                            {[tenant.sub_division, tenant.tehsil].filter(Boolean).join(" · ") ||
                              "Area not stated"}
                          </small>
                        </td>
                        <td data-label="Login">
                          <span
                            className={`account-state ${tenant.account_id ? (tenant.account_active ? "is-active" : "is-inactive") : "is-missing"}`}
                          >
                            {tenant.account_id
                              ? tenant.account_active
                                ? "Active"
                                : "Inactive"
                              : "Not created"}
                          </span>
                          <small className="num">
                            {tenant.username ?? tenant.suggested_username}
                          </small>
                        </td>
                        <td data-label="Actions">
                          <div className="account-row-actions">
                            {!tenant.account_id ? (
                              <button type="button" onClick={() => select(tenant, "create")}>
                                <UserPlus className="size-4" />
                                Create login
                              </button>
                            ) : (
                              <>
                                <button type="button" onClick={() => select(tenant, "reset")}>
                                  <KeyRound className="size-4" />
                                  Reset password
                                </button>
                                <button type="button" onClick={() => select(tenant, "status")}>
                                  {tenant.account_active ? "Deactivate" : "Activate"}
                                </button>
                              </>
                            )}
                            {districtManager && tenant.kind !== "office" && (
                              <button type="button" onClick={() => select(tenant, "assign")}>
                                Assign office
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="account-pagination">
              <span className="num">
                {directory.data.total} records · Page {page} of{" "}
                {Math.max(1, Math.ceil(directory.data.total / 20))}
              </span>
              <div>
                <button
                  type="button"
                  className="auth-secondary"
                  disabled={page === 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="auth-secondary"
                  disabled={page * 20 >= directory.data.total}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {selection && (
        <AccountAction selection={selection} onClose={() => setSelection(null)} onSaved={refresh} />
      )}
    </section>
  );
}

function CreateOffice({
  principal,
  onSaved,
}: {
  principal: AccessContext;
  onSaved: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const districts = [
    ...new Map(
      principal.memberships
        .filter((m) => m.tenant_kind === "district" && m.permissions.includes("accounts.manage"))
        .map((m) => [m.district_id, m]),
    ).values(),
  ];
  return (
    <section className="panel account-setup-card">
      <Building2 className="size-6 text-kurram" aria-hidden />
      <h3>Create an administrative office</h3>
      <p>Add an office first, then create its username and password from the directory.</p>
      <button type="button" className="auth-secondary" onClick={() => setOpen(true)}>
        <UserPlus className="size-4" />
        New office
      </button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent>
          <DialogTitle>Create an office</DialogTitle>
          <DialogDescription>
            The Deputy Commissioner controls office permissions and institution assignments.
          </DialogDescription>
          <form
            className="account-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              setBusy(true);
              setError("");
              try {
                await api("/api/admin/offices", {
                  district_id: fields.get("district_id"),
                  name: fields.get("name"),
                  section: fields.get("section"),
                  sub_division: String(fields.get("sub_division") ?? "").trim() || null,
                  management: fields.get("management"),
                  reason: fields.get("reason"),
                  request_id: crypto.randomUUID(),
                });
                await onSaved();
                setOpen(false);
              } catch (err) {
                setError(err instanceof Error ? err.message : "The office could not be created.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              District
              <select name="district_id" required>
                {districts.map((d) => (
                  <option value={d.district_id} key={d.district_id}>
                    {d.tenant_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Office name
              <input
                name="name"
                required
                minLength={3}
                maxLength={200}
                placeholder="Enter the official office name"
              />
            </label>
            <div className="account-form-grid">
              <label>
                Gender
                <select name="section">
                  <option>Male</option>
                  <option>Female</option>
                </select>
              </label>
              <label>
                Permissions
                <select name="management">
                  <option value="view">View only</option>
                  <option value="manage">Manage assigned institutions</option>
                </select>
              </label>
            </div>
            <label>
              Sub-division (optional)
              <input name="sub_division" maxLength={100} />
            </label>
            <label>
              Reason
              <textarea name="reason" required minLength={8} maxLength={500} />
            </label>
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <button className="auth-primary" type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create office"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AccountAction({
  selection,
  onClose,
  onSaved,
}: {
  selection: Selection;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { tenant, action, requestId } = selection;
  const [review, setReview] = useState<Record<string, unknown> | null>(null);
  const [formDraft, setFormDraft] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [credential, setCredential] = useState<OneTimeCredential | null>(null);
  const [officeSearch, setOfficeSearch] = useState("");
  const offices = useQuery({
    queryKey: ["account-offices", officeSearch],
    queryFn: async () =>
      directorySchema.parse(
        await api(`/api/admin/offices?${new URLSearchParams({ search: officeSearch })}`),
      ),
    enabled: action === "assign",
    retry: false,
  });
  const title = {
    create: "Create institution login",
    reset: "Reset account password",
    status: tenant.account_active ? "Deactivate account" : "Activate account",
    assign: "Assign an administrative office",
  }[action];
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const path = {
        create: "accounts",
        reset: "password-reset",
        status: "account-status",
        assign: "assignments",
      }[action];
      const result = await api(`/api/admin/${path}`, review);
      if (action === "create" || action === "reset")
        setCredential(oneTimeCredentialSchema.parse(result));
      await onSaved();
      if (action !== "create" && action !== "reset") onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The change could not be saved.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent className="account-action-dialog">
        <DialogTitle>{credential ? "Login details — save privately" : title}</DialogTitle>
        <DialogDescription>{tenant.name}</DialogDescription>
        {credential ? (
          <div className="account-form">
            <div className="auth-notice auth-information">
              This password is shown only once and is not stored in the account directory. Share it
              privately with the authorized user.
            </div>
            <label>
              Username
              <input readOnly value={credential.account.username} />
            </label>
            <label>
              New password
              <input
                readOnly
                value={
                  credential.temporary_password ?? "Use Reset password to issue a new password."
                }
                onFocus={(event) => event.target.select()}
                autoComplete="off"
              />
            </label>
            <button type="button" className="auth-primary" onClick={onClose}>
              I have saved the login details
            </button>
          </div>
        ) : review ? (
          <div className="account-form">
            <div className="auth-notice auth-information">
              <div>
                <strong>Review before confirming</strong>
                <p>
                  {action === "reset"
                    ? "The current password will be replaced. The new password will be shown once."
                    : action === "status"
                      ? tenant.account_active
                        ? "The user will lose access to this workspace."
                        : "The user will regain access to this workspace."
                      : action === "assign"
                        ? "This changes which administrative office can access this institution."
                        : "A unique password will be generated for this account. The account cannot choose its own permissions."}
                </p>
              </div>
            </div>
            {action === "create" && (
              <p>
                Username: <strong className="num">{String(review["username"])}</strong>
              </p>
            )}
            <p>Reason: {String(review["reason"])}</p>
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <div className="account-row-actions">
              <button
                type="button"
                className="auth-secondary"
                disabled={busy}
                onClick={() => {
                  setFormDraft(review);
                  setReview(null);
                }}
              >
                Back
              </button>
              <button
                type="button"
                className="auth-primary"
                disabled={busy}
                onClick={() => void submit()}
              >
                {busy ? "Saving…" : "Confirm and save"}
              </button>
            </div>
          </div>
        ) : (
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const base = { reason: fields.get("reason"), request_id: requestId };
              setReview(
                action === "create"
                  ? {
                      ...base,
                      tenant_id: tenant.id,
                      username: fields.get("username"),
                      display_name: fields.get("display_name"),
                    }
                  : action === "assign"
                    ? {
                        ...base,
                        institution_id: tenant.id,
                        office_id: fields.get("office_id"),
                        management: fields.get("management"),
                      }
                    : {
                        ...base,
                        tenant_id: tenant.id,
                        ...(action === "status" ? { active: !tenant.account_active } : {}),
                      },
              );
            }}
          >
            {action === "create" && (
              <>
                <label>
                  Username
                  <input
                    name="username"
                    required
                    minLength={3}
                    maxLength={64}
                    defaultValue={String(formDraft["username"] ?? tenant.suggested_username)}
                    autoCapitalize="none"
                    spellCheck={false}
                    pattern="[a-z0-9][a-z0-9._-]*[a-z0-9]"
                  />
                </label>
                <label>
                  Account display name
                  <input
                    name="display_name"
                    required
                    minLength={2}
                    maxLength={200}
                    defaultValue={String(formDraft["display_name"] ?? tenant.name.slice(0, 200))}
                  />
                </label>
              </>
            )}
            {action === "assign" && (
              <>
                <label>
                  Find an office
                  <input
                    value={officeSearch}
                    maxLength={100}
                    onChange={(event) => setOfficeSearch(event.target.value)}
                  />
                </label>
                <label>
                  Administrative office
                  <select
                    name="office_id"
                    required
                    defaultValue={String(formDraft["office_id"] ?? "")}
                    disabled={!offices.data?.rows.length}
                  >
                    <option value="">Select an office</option>
                    {offices.data?.rows.map((office) => (
                      <option value={office.id} key={office.id}>
                        {office.name} · {office.section}
                      </option>
                    ))}
                  </select>
                </label>
                {offices.isError && (
                  <p className="account-error" role="alert">
                    {offices.error.message}
                  </p>
                )}
                <label>
                  Office access
                  <select
                    name="management"
                    defaultValue={String(formDraft["management"] ?? "view")}
                  >
                    <option value="view">View only</option>
                    <option value="manage">Manage this institution and its accounts</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Reason
              <textarea
                name="reason"
                defaultValue={String(formDraft["reason"] ?? "")}
                required
                minLength={8}
                maxLength={500}
              />
            </label>
            <button
              type="submit"
              className="auth-primary"
              disabled={action === "assign" && !offices.data?.rows.length}
            >
              Review change
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
