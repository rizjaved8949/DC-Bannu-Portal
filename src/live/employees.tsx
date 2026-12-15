import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { UserPlus, Search, IdCard, Pencil, AlertTriangle, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { AccessContext } from "@/lib/auth/contracts";
import {
  employeeListSchema,
  employeeSchema,
  employeeSaveSchema,
  organizationConfigurationSchema,
  formatIdentity,
  isValidIdentity,
  type Employee,
  type OrganizationDesignation,
} from "@/lib/workspace/organization";
import { InstitutionPicker } from "./attendance";
import { PageHeader } from "./page-header";

async function api(path: string, input?: unknown) {
  const r = await fetch("/api/workspace/" + path, {
    method: input === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: input === undefined ? {} : { "content-type": "application/json" },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const v = await r.json().catch(() => null);
  if (!r.ok) throw new Error(v?.message ?? "Could not load or save this employee. Please retry.");
  return v;
}

const ownInstitution = (principal: AccessContext) =>
  principal.memberships.find((m) => m.tenant_kind === "school" || m.tenant_kind === "hospital");

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="att-field">
      {label}
      {children}
      {error ? (
        <small className="att-field-error">{error}</small>
      ) : hint ? (
        <small>{hint}</small>
      ) : null}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Registration and editing                                            */
/* ------------------------------------------------------------------ */

const blank = {
  name: "",
  father_name: "",
  cnic: "",
  b_form: "",
  dob: "",
  gender: "",
  address: "",
  district: "",
  tehsil: "",
  designation_id: "",
  mobile: "",
  additional_contact: "",
};

function EmployeeForm({
  institution,
  employee,
  designations,
  onClose,
  onSaved,
}: {
  institution: string;
  employee: Employee | null;
  designations: OrganizationDesignation[];
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const [form, setForm] = useState({
    ...blank,
    ...(employee
      ? {
          name: employee.name,
          father_name: employee.father_name ?? "",
          cnic: employee.cnic ?? "",
          b_form: employee.b_form ?? "",
          dob: employee.dob ?? "",
          gender: employee.gender ?? "",
          address: employee.address ?? "",
          district: employee.district ?? "",
          tehsil: employee.tehsil ?? "",
          designation_id: employee.designation_id ?? "",
          mobile: employee.mobile ?? "",
          additional_contact: employee.additional_contact ?? "",
        }
      : {}),
  });
  const [idType, setIdType] = useState<"cnic" | "b_form">(employee?.b_form ? "b_form" : "cnic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof blank, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const today = new Date().toISOString().slice(0, 10);
  const idValue = idType === "cnic" ? form.cnic : form.b_form;
  const idBad = idValue !== "" && !isValidIdentity(idValue);
  const active = designations.filter((d) => d.active && d.category_active);
  // A retired designation is still shown while it is the one on this record.
  const options = active.some((d) => d.id === form.designation_id)
    ? active
    : [...active, ...designations.filter((d) => d.id === form.designation_id)];

  const complete =
    form.name.trim().length >= 2 &&
    form.father_name.trim().length >= 2 &&
    isValidIdentity(idValue) &&
    form.dob !== "" &&
    form.dob <= today &&
    form.gender !== "" &&
    form.address.trim().length >= 5 &&
    form.district.trim().length >= 2 &&
    form.tehsil.trim().length >= 2 &&
    form.designation_id !== "";

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const input = employeeSaveSchema.parse({
        institution_id: institution,
        person_id: employee?.id ?? null,
        expected_version: employee?.version ?? 0,
        name: form.name.trim(),
        father_name: form.father_name.trim(),
        cnic: idType === "cnic" ? form.cnic.trim() : null,
        b_form: idType === "b_form" ? form.b_form.trim() : null,
        dob: form.dob,
        gender: form.gender,
        address: form.address.trim(),
        district: form.district.trim(),
        tehsil: form.tehsil.trim(),
        designation_id: form.designation_id,
        mobile: form.mobile.trim() || null,
        additional_contact: form.additional_contact.trim() || null,
        request_id: crypto.randomUUID(),
        reason: employee
          ? "Updating employee information"
          : "Registering an employee with complete information",
      });
      const saved = employeeSchema.parse(await api("employee-save", input));
      onSaved(saved.name);
    } catch (e) {
      setError(
        e instanceof z.ZodError
          ? (e.issues[0]?.message ?? "Please check every required field.")
          : (e as Error).message,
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
        <DialogTitle>{employee ? `Edit ${employee.name}` : "Register an employee"}</DialogTitle>
        <DialogDescription>
          Record the employee&rsquo;s complete information. Every field marked required must be
          filled in before the record can be saved.
        </DialogDescription>
        <div className="att-stack">
          <p className="live-form-section">Personal information</p>
          <Field label="Full name (required)">
            <input
              value={form.name}
              maxLength={200}
              onChange={(e) => set("name", e.target.value)}
            />
          </Field>
          <Field label="Father’s name (required)">
            <input
              value={form.father_name}
              maxLength={200}
              onChange={(e) => set("father_name", e.target.value)}
            />
          </Field>
          <Field
            label="Identity document (required)"
            hint="Use a B-Form only where the employee has no CNIC."
          >
            <select value={idType} onChange={(e) => setIdType(e.target.value as "cnic" | "b_form")}>
              <option value="cnic">CNIC</option>
              <option value="b_form">B-Form</option>
            </select>
          </Field>
          <Field
            label={`${idType === "cnic" ? "CNIC" : "B-Form"} number (required)`}
            error={idBad ? "Enter 13 digits in the printed format 12345-1234567-1." : undefined}
            hint="For example: 12345-1234567-1"
          >
            <input
              value={idValue}
              inputMode="numeric"
              placeholder="12345-1234567-1"
              aria-invalid={idBad}
              onChange={(e) => set(idType, formatIdentity(e.target.value))}
            />
          </Field>
          <Field label="Date of birth (required)">
            <input
              type="date"
              value={form.dob}
              max={today}
              onChange={(e) => set("dob", e.target.value)}
            />
          </Field>
          <Field label="Gender (required)">
            <select value={form.gender} onChange={(e) => set("gender", e.target.value)}>
              <option value="">Choose one</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </Field>

          <p className="live-form-section">Address</p>
          <Field label="Complete address (required)">
            <textarea
              rows={2}
              value={form.address}
              maxLength={1000}
              placeholder="House, street, village or mohallah"
              onChange={(e) => set("address", e.target.value)}
            />
          </Field>
          <Field label="District (required)">
            <input
              value={form.district}
              maxLength={100}
              onChange={(e) => set("district", e.target.value)}
            />
          </Field>
          <Field label="Tehsil (required)">
            <input
              value={form.tehsil}
              maxLength={100}
              onChange={(e) => set("tehsil", e.target.value)}
            />
          </Field>

          <p className="live-form-section">Role and contact</p>
          <Field
            label="Designation (required)"
            hint={
              options.length === 0
                ? "No designation has been allowed for this institution yet. Ask your officer to configure them."
                : "Only the designations allowed for this institution are listed."
            }
          >
            <select
              value={form.designation_id}
              disabled={options.length === 0}
              onChange={(e) => set("designation_id", e.target.value)}
            >
              <option value="">Choose a designation</option>
              {options.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.category_name} — {d.name}
                  {d.active && d.category_active ? "" : " (retired)"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mobile number (optional)">
            <input
              value={form.mobile}
              inputMode="tel"
              placeholder="0300-1234567"
              maxLength={24}
              onChange={(e) => set("mobile", e.target.value)}
            />
          </Field>
          <Field label="Other contact details (optional)">
            <input
              value={form.additional_contact}
              maxLength={500}
              onChange={(e) => set("additional_contact", e.target.value)}
            />
          </Field>
          <p className="att-note">
            Photographs and documents are not collected at this stage. The record is ready to hold
            them later.
          </p>
        </div>
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        <div className="att-dialog-actions">
          <button className="auth-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="auth-primary" disabled={busy || !complete} onClick={() => void save()}>
            {busy ? "Saving…" : employee ? "Save changes" : "Register employee"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Detail view                                                         */
/* ------------------------------------------------------------------ */

const detailRows: [keyof Employee, string][] = [
  ["father_name", "Father’s name"],
  ["cnic", "CNIC number"],
  ["b_form", "B-Form number"],
  ["dob", "Date of birth"],
  ["gender", "Gender"],
  ["category", "Staff group"],
  ["designation", "Designation"],
  ["mobile", "Mobile number"],
  ["additional_contact", "Other contact details"],
  ["address", "Complete address"],
  ["district", "District"],
  ["tehsil", "Tehsil"],
  ["institution_name", "Institution"],
  ["inactive_from", "Leaves the list from"],
];

function EmployeeDetails({
  employee,
  canManage,
  onEdit,
  onClose,
}: {
  employee: Employee;
  canManage: boolean;
  onEdit: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="att-dialog">
        <DialogTitle>{employee.name}</DialogTitle>
        <DialogDescription>
          {[employee.designation, employee.institution_name].filter(Boolean).join(" · ")}
        </DialogDescription>
        {!employee.complete && (
          <p className="att-note">
            <AlertTriangle size={16} aria-hidden /> This name came from the uploaded register and
            has no complete record yet. Fields the source file did not give are left blank and are
            never estimated.
          </p>
        )}
        <table className="ledger">
          <tbody>
            {detailRows.map(([key, label]) => {
              const value = employee[key];
              if (value === null || value === undefined || value === "") return null;
              return (
                <tr key={key}>
                  <td data-label="Field">{label}</td>
                  <td data-label="Value">{String(value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="att-dialog-actions">
          <button className="auth-secondary" onClick={onClose}>
            Close
          </button>
          {canManage && (
            <button className="auth-primary" onClick={onEdit}>
              <Pencil size={17} aria-hidden />
              {employee.complete ? "Edit information" : "Complete this record"}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Employee directory                                                  */
/* ------------------------------------------------------------------ */

export function EmployeeDirectory({ principal }: { principal: AccessContext }) {
  const queryClient = useQueryClient();
  const own = ownInstitution(principal);
  const [institution, setInstitution] = useState<string | null>(own?.tenant_id ?? null);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Employee | null>(null);
  const [editing, setEditing] = useState<Employee | null | "new">(null);
  const [notice, setNotice] = useState("");

  const list = useQuery({
    queryKey: ["employees", institution, search, page],
    queryFn: async () =>
      employeeListSchema.parse(
        await api(
          "employees?" +
            new URLSearchParams({
              ...(institution ? { institution } : {}),
              search,
              page: String(page),
            }),
        ),
      ),
  });
  const configuration = useQuery({
    queryKey: ["org-configuration", institution],
    queryFn: async () =>
      organizationConfigurationSchema.parse(
        await api("org-configuration?institution=" + institution),
      ),
    enabled: Boolean(institution),
  });

  const canManage = Boolean(
    institution &&
    principal.memberships.some(
      (m) =>
        (m.tenant_kind === "school" || m.tenant_kind === "hospital") &&
        m.tenant_id === institution &&
        m.permissions.includes("personnel.manage"),
    ),
  );
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["employees"] });
    void queryClient.invalidateQueries({ queryKey: ["org-configuration"] });
  };
  const rows = list.data?.rows ?? [];
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;

  if (!institution)
    return (
      <>
        <PageHeader
          title="Employees"
          description="Open an institution to see its employees and their complete records."
        />
        <InstitutionPicker principal={principal} onSelect={setInstitution} />
      </>
    );

  return (
    <>
      <PageHeader
        title="Employees"
        description={
          canManage
            ? "Register employees with their complete information. Designations come from the list your officer allows for this institution."
            : "Employee records for the institutions you are authorized to see."
        }
      />
      <section className="panel">
        <div className="live-toolbar">
          {!own && (
            <button
              className="auth-secondary"
              onClick={() => {
                setInstitution(null);
                setPage(1);
              }}
            >
              Choose another institution
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(typed.trim());
              setPage(1);
            }}
          >
            <label className="att-field">
              Find an employee
              <input
                value={typed}
                maxLength={100}
                placeholder="Search by name or designation"
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <button className="auth-secondary" type="submit">
              <Search size={17} aria-hidden /> Search
            </button>
          </form>
          {canManage && (
            <button className="auth-primary" onClick={() => setEditing("new")}>
              <UserPlus size={18} aria-hidden /> Register an employee
            </button>
          )}
        </div>
        {notice && <p className="att-note">{notice}</p>}
        {list.isError && (
          <p className="att-error" role="alert">
            {list.error.message}
          </p>
        )}
        {list.isPending ? (
          <p>Loading employees…</p>
        ) : rows.length === 0 ? (
          <p className="att-note">
            No employees yet.
            {canManage ? " Use “Register an employee” to add the first one." : ""}
          </p>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>Name</th>
                <th>Designation</th>
                <th>Identity</th>
                <th>Record</th>
                <th>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td data-label="Name">
                    {e.name}
                    {e.father_name ? <small> · s/o {e.father_name}</small> : null}
                  </td>
                  <td data-label="Designation">{e.designation ?? "—"}</td>
                  <td data-label="Identity" className="num">
                    {e.cnic ?? e.b_form ?? "—"}
                  </td>
                  <td data-label="Record">
                    {e.complete ? (
                      <span className="att-status att-present">
                        <IdCard size={16} /> Complete
                      </span>
                    ) : (
                      <span className="att-status att-leave">
                        <AlertTriangle size={16} /> Name only
                      </span>
                    )}
                  </td>
                  <td data-label="Open">
                    <button className="auth-secondary" onClick={() => setOpen(e)}>
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pages > 1 && (
          <div className="att-dialog-actions">
            <button
              className="auth-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {pages}
            </span>
            <button
              className="auth-secondary"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
      {open && (
        <EmployeeDetails
          employee={open}
          canManage={canManage}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
          }}
        />
      )}
      {editing && (
        <EmployeeForm
          institution={institution}
          employee={editing === "new" ? null : editing}
          designations={configuration.data?.designations ?? []}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null);
            setNotice(`${name} has been saved.`);
            refresh();
          }}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Designation management — officers and the district                  */
/* ------------------------------------------------------------------ */

function AddName({
  title,
  label,
  placeholder,
  busy,
  onAdd,
}: {
  title: string;
  label: string;
  placeholder: string;
  busy: boolean;
  onAdd: (name: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <form
      className="live-inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(value.trim());
        setValue("");
      }}
    >
      <label className="att-field">
        {label}
        <input
          value={value}
          maxLength={120}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button className="auth-secondary" type="submit" disabled={busy || value.trim().length < 2}>
        <Plus size={17} aria-hidden /> {title}
      </button>
    </form>
  );
}

export function DesignationManagement({ principal }: { principal: AccessContext }) {
  const queryClient = useQueryClient();
  const [institution, setInstitution] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const configuration = useQuery({
    queryKey: ["org-configuration", institution],
    queryFn: async () =>
      organizationConfigurationSchema.parse(
        await api("org-configuration?institution=" + institution),
      ),
    enabled: Boolean(institution),
  });
  const data = configuration.data;

  const send = async (input: Record<string, unknown>, done: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("org-configure", {
        ...input,
        institution_id: institution,
        request_id: crypto.randomUUID(),
      });
      setNotice(done);
      await queryClient.invalidateQueries({ queryKey: ["org-configuration", institution] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!institution)
    return (
      <>
        <PageHeader
          title="Designation management"
          description="Choose which employee and staff designations each institution may use. Institutions can only pick from the list you allow here."
        />
        <InstitutionPicker principal={principal} onSelect={setInstitution} />
      </>
    );

  return (
    <>
      <PageHeader
        title="Designation management"
        description="Choose which employee and staff designations this institution may use. Retiring one keeps every employee already recorded against it."
      />
      <section className="panel">
        <div className="live-toolbar">
          <button className="auth-secondary" onClick={() => setInstitution(null)}>
            Choose another institution
          </button>
          {data && (
            <div>
              <h2>{data.institution_name}</h2>
              <p>
                {data.designations.filter((d) => d.active && d.category_active).length} of{" "}
                {data.designations.length} designations in use
              </p>
            </div>
          )}
        </div>
        {configuration.isError && (
          <p className="att-error" role="alert">
            {configuration.error.message}
          </p>
        )}
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="att-note">{notice}</p>}
        {configuration.isPending ? (
          <p>Loading designations…</p>
        ) : !data ? null : !data.can_manage ? (
          <p className="att-note">
            You can see these designations but you are not authorized to change them.
          </p>
        ) : (
          <>
            <AddName
              title="Add group"
              label="New staff group"
              placeholder="For example: Teaching staff"
              busy={busy}
              onAdd={(name) =>
                void send(
                  {
                    action: "category.add",
                    name,
                    reason: "Adding a staff group for this institution",
                  },
                  `Added the group “${name}”.`,
                )
              }
            />
            {data.categories.map((category) => {
              const owned = data.designations.filter((d) => d.category_id === category.id);
              return (
                <fieldset key={category.id} className="att-stack">
                  <legend className="live-form-section">
                    {category.name}
                    {!category.active && " (retired)"}
                  </legend>
                  <button
                    className="live-text-link"
                    disabled={busy}
                    onClick={() =>
                      void send(
                        {
                          action: "category.status",
                          id: category.id,
                          active: !category.active,
                          reason: category.active
                            ? "Retiring a staff group this institution no longer uses"
                            : "Restoring a staff group this institution uses again",
                        },
                        category.active
                          ? `Retired the group “${category.name}”.`
                          : `Restored the group “${category.name}”.`,
                      )
                    }
                  >
                    {category.active ? "Retire this group" : "Restore this group"}
                  </button>
                  <table className="ledger">
                    <tbody>
                      {owned.map((d) => (
                        <tr key={d.id}>
                          <td data-label="Designation">
                            {d.name}
                            {!d.active && <small> · retired</small>}
                          </td>
                          <td data-label="In use" className="num">
                            {d.in_use} {d.in_use === 1 ? "employee" : "employees"}
                          </td>
                          <td data-label="Change">
                            <button
                              className="live-text-link"
                              disabled={busy}
                              onClick={() =>
                                void send(
                                  {
                                    action: "designation.status",
                                    id: d.id,
                                    active: !d.active,
                                    reason: d.active
                                      ? "Retiring a designation this institution no longer uses"
                                      : "Restoring a designation this institution uses again",
                                  },
                                  d.active ? `Retired “${d.name}”.` : `Restored “${d.name}”.`,
                                )
                              }
                            >
                              {d.active ? "Retire" : "Restore"}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {owned.length === 0 && (
                        <tr>
                          <td data-label="Designation" colSpan={3}>
                            No designation in this group yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  {category.active && (
                    <AddName
                      title="Add designation"
                      label={`New designation in ${category.name}`}
                      placeholder="For example: Senior Subject Specialist"
                      busy={busy}
                      onAdd={(name) =>
                        void send(
                          {
                            action: "designation.add",
                            category_id: category.id,
                            name,
                            reason: "Adding a designation this institution requires",
                          },
                          `Added “${name}”.`,
                        )
                      }
                    />
                  )}
                </fieldset>
              );
            })}
          </>
        )}
      </section>
    </>
  );
}
