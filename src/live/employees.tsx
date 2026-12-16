import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  UserPlus,
  Search,
  IdCard,
  Pencil,
  AlertTriangle,
  Plus,
  Users,
  CheckCircle2,
  ClipboardList,
  FileWarning,
  ArrowLeft,
  Check,
  Circle,
  Lock,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { AccessContext } from "@/lib/auth/contracts";
import {
  employeeListSchema,
  employeeSchema,
  employeeSaveSchema,
  organizationConfigurationSchema,
  formatIdentity,
  isValidIdentity,
  employmentTypes,
  dutyShifts,
  councils,
  requiredCouncil,
  personnelNumberPattern,
  type Employee,
  type OrganizationDesignation,
  type StaffGroup,
} from "@/lib/workspace/organization";
import { InstitutionPicker } from "./attendance";
import { addYears, pakistanToday, showDate } from "./dates";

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

/* ------------------------------------------------------------------ */
/* Staff groups and the details each one needs                         */
/* ------------------------------------------------------------------ */

const groupLabels: Record<StaffGroup, string> = {
  doctor: "Doctors",
  nurse: "Nursing staff",
  paramedic: "Paramedics",
  administration: "Administrative staff",
  support: "Support staff",
  health_staff: "Other health staff",
  teacher: "Teaching staff",
  school_support: "Non-teaching staff",
};
const groupsFor = (kind: "school" | "hospital"): StaffGroup[] =>
  kind === "hospital"
    ? ["doctor", "nurse", "paramedic", "administration", "support", "health_staff"]
    : ["teacher", "school_support"];

const councilNames: Record<(typeof councils)[number], string> = {
  PMDC: "PMDC — Pakistan Medical and Dental Council",
  PNMC: "PNMC — Pakistan Nursing and Midwifery Council",
  "Pharmacy Council of Pakistan": "Pharmacy Council of Pakistan",
  Other: "Another council or board",
};

/** Suggestions only; any qualification can be typed. */
const qualificationHints: Record<StaffGroup, string[]> = {
  doctor: ["MBBS", "MBBS, FCPS", "MBBS, MCPS", "MBBS, MS", "MBBS, MD", "BDS", "BDS, FCPS"],
  nurse: [
    "Diploma in General Nursing",
    "Diploma in Midwifery",
    "BSc Nursing (Generic)",
    "Post-RN BSc Nursing",
    "Lady Health Visitor diploma",
  ],
  paramedic: [
    "Pharm-D",
    "Diploma in Pharmacy (Category B)",
    "Diploma in Medical Laboratory Technology",
    "Diploma in Radiology Technology",
    "Diploma in Anaesthesia Technology",
    "Diploma in Operation Theatre Technology",
    "Dispenser course",
  ],
  administration: [
    "Intermediate",
    "Bachelor's degree",
    "Master's degree",
    "Diploma in Computer Science",
  ],
  support: ["No formal education", "Primary", "Middle", "Matric"],
  health_staff: ["Matric", "Intermediate", "Certificate course"],
  teacher: ["B.Ed", "M.Ed", "BA, B.Ed", "BSc, B.Ed", "MA, B.Ed", "MSc, B.Ed", "PTC", "CT"],
  school_support: ["No formal education", "Primary", "Middle", "Matric", "Intermediate"],
};
const specializationFor = (group: StaffGroup | null) =>
  group === "doctor"
    ? {
        label: "Speciality",
        hint: "For example: General medicine, Gynaecology and obstetrics, Paediatrics.",
        options: [
          "General medicine",
          "Family medicine",
          "Emergency medicine",
          "Gynaecology and obstetrics",
          "Paediatrics",
          "General surgery",
          "Anaesthesia",
          "Radiology",
          "Pathology",
          "Dentistry",
        ],
      }
    : group === "nurse"
      ? {
          label: "Area of practice",
          hint: "For example: Labour room, Emergency, Ward.",
          options: ["Labour room", "Emergency", "Ward", "Operation theatre", "Outpatients"],
        }
      : group === "paramedic"
        ? {
            label: "Technical field",
            hint: "For example: Laboratory, Pharmacy, X-ray, Operation theatre.",
            options: [
              "Laboratory",
              "Pharmacy",
              "X-ray",
              "Operation theatre",
              "Dispensary",
              "Vaccination",
            ],
          }
        : group === "teacher"
          ? {
              label: "Subject taught",
              hint: "For example: Mathematics, English, General science.",
              options: [
                "Mathematics",
                "English",
                "Urdu",
                "General science",
                "Islamiyat",
                "Pakistan studies",
              ],
            }
          : null;

const shiftHints: Record<(typeof dutyShifts)[number], string> = {
  Morning: "08:00 – 14:00",
  Evening: "14:00 – 20:00",
  Night: "20:00 – 08:00",
  Rotating: "Changes by roster",
};

export function Field({
  label,
  required,
  hint,
  error,
  wide,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`att-field${wide ? " staff-wide" : ""}`}>
      <span>
        {label}
        {required ? (
          <em className="staff-required"> required</em>
        ) : (
          <em className="staff-optional"> optional</em>
        )}
      </span>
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
/* Registration and editing — a full page, in five sections            */
/* ------------------------------------------------------------------ */

const blank = {
  designation_id: "",
  name: "",
  father_name: "",
  cnic: "",
  b_form: "",
  dob: "",
  gender: "",
  employment_type: "",
  bps: "",
  personnel_number: "",
  appointment_date: "",
  posting_date: "",
  duty_shift: "",
  qualification: "",
  specialization: "",
  council: "",
  council_number: "",
  council_valid_until: "",
  mobile: "",
  additional_contact: "",
  address: "",
  district: "North Waziristan",
  tehsil: "",
};
type FormState = typeof blank;

const fromEmployee = (e: Employee): FormState => ({
  designation_id: e.designation_id ?? "",
  name: e.name,
  father_name: e.father_name ?? "",
  cnic: e.cnic ?? "",
  b_form: e.b_form ?? "",
  dob: e.dob ?? "",
  gender: e.gender ?? "",
  employment_type: e.employment_type ?? "",
  bps: e.bps === null ? "" : String(e.bps),
  personnel_number: e.personnel_number ?? "",
  appointment_date: e.appointment_date ?? "",
  posting_date: e.posting_date ?? "",
  duty_shift: e.duty_shift ?? "",
  qualification: e.qualification ?? "",
  specialization: e.specialization ?? "",
  council: e.council ?? "",
  council_number: e.council_number ?? "",
  council_valid_until: e.council_valid_until ?? "",
  mobile: e.mobile ?? "",
  additional_contact: e.additional_contact ?? "",
  address: e.address ?? "",
  district: e.district ?? "North Waziristan",
  tehsil: e.tehsil ?? "",
});

const sections = [
  ["post", "Post and designation"],
  ["personal", "Personal information"],
  ["service", "Service record"],
  ["professional", "Qualification and registration"],
  ["contact", "Contact and address"],
] as const;
type SectionId = (typeof sections)[number][0];

function StaffForm({
  institution,
  institutionName,
  kind,
  employee,
  designations,
  onCancel,
  onSaved,
}: {
  institution: string;
  institutionName: string;
  kind: "school" | "hospital";
  employee: Employee | null;
  designations: OrganizationDesignation[];
  onCancel: () => void;
  onSaved: (employee: Employee) => void;
}) {
  const [form, setForm] = useState<FormState>(employee ? fromEmployee(employee) : blank);
  const [idType, setIdType] = useState<"cnic" | "b_form">(employee?.b_form ? "b_form" : "cnic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const today = pakistanToday();
  const hospital = kind === "hospital";

  // Only the designations the office allows; a retired one stays visible while it is on this record.
  const usable = designations.filter(
    (d) => (d.active && d.category_active) || d.id === form.designation_id,
  );
  const byGroup = useMemo(() => {
    const groups = new Map<string, OrganizationDesignation[]>();
    for (const d of usable)
      groups.set(d.category_name, [...(groups.get(d.category_name) ?? []), d]);
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [usable]);
  const chosen = designations.find((d) => d.id === form.designation_id) ?? null;
  const group = (chosen?.attendance_category ?? null) as StaffGroup | null;
  const fixedCouncil = hospital ? requiredCouncil(group) : null;
  const council = fixedCouncil ?? form.council;
  const specialization = specializationFor(group);

  const idValue = idType === "cnic" ? form.cnic : form.b_form;
  const errors: Partial<Record<keyof FormState | "identity", string>> = {};
  if (idValue && !isValidIdentity(idValue))
    errors.identity = "Enter 13 digits in the printed format 12345-1234567-1.";
  if (form.dob && form.dob > today) errors.dob = "The date of birth cannot be in the future.";
  if (form.appointment_date) {
    if (form.appointment_date > today)
      errors.appointment_date = "The first appointment cannot be in the future.";
    else if (form.dob && form.appointment_date < addYears(form.dob, 15))
      errors.appointment_date = "The first appointment must be at least 15 years after birth.";
  }
  if (form.posting_date) {
    if (form.posting_date > today)
      errors.posting_date = "The posting date cannot be in the future.";
    else if (form.appointment_date && form.posting_date < form.appointment_date)
      errors.posting_date = "The posting cannot be before the first appointment.";
  }
  if (form.personnel_number && !personnelNumberPattern.test(form.personnel_number.trim()))
    errors.personnel_number = "Use 2–40 letters, numbers, dashes or slashes.";
  if (form.mobile && form.mobile.replace(/\D/g, "").length < 7)
    errors.mobile = "Enter a complete mobile number.";
  const councilExpired =
    form.council_valid_until !== "" && form.council_valid_until < today && council !== "";

  const checks: [SectionId, string, boolean][] = [
    ["post", "Designation", form.designation_id !== ""],
    ["personal", "Full name", form.name.trim().length >= 2],
    ["personal", "Father’s name", form.father_name.trim().length >= 2],
    ["personal", idType === "cnic" ? "CNIC number" : "B-Form number", isValidIdentity(idValue)],
    ["personal", "Date of birth", form.dob !== "" && !errors.dob],
    ["personal", "Gender", form.gender !== ""],
    ["service", "Employment type", form.employment_type !== ""],
    ...(form.employment_type === "Regular"
      ? ([["service", "Pay scale (BPS)", form.bps !== ""]] as [SectionId, string, boolean][])
      : []),
    ["service", "First appointment", form.appointment_date !== "" && !errors.appointment_date],
    ["service", "Posted to this institution", form.posting_date !== "" && !errors.posting_date],
    ...(hospital
      ? ([["service", "Usual duty shift", form.duty_shift !== ""]] as [
          SectionId,
          string,
          boolean,
        ][])
      : []),
    ["professional", "Qualification", form.qualification.trim().length >= 2],
    ...(fixedCouncil
      ? ([
          [
            "professional",
            `${fixedCouncil} registration number`,
            form.council_number.trim().length >= 2,
          ],
        ] as [SectionId, string, boolean][])
      : []),
    ["contact", "Complete address", form.address.trim().length >= 5],
    ["contact", "District", form.district.trim().length >= 2],
    ["contact", "Tehsil", form.tehsil.trim().length >= 2],
  ];
  const optionalProblems =
    Boolean(errors.personnel_number) ||
    Boolean(errors.mobile) ||
    (!fixedCouncil && (form.council === "") !== (form.council_number.trim() === ""));
  const missing = checks.filter(([, , ok]) => !ok);
  const done = checks.length - missing.length;
  const ready = missing.length === 0 && !optionalProblems;

  const save = async () => {
    setTried(true);
    if (!ready) {
      setError(
        optionalProblems && missing.length === 0
          ? "Please correct the highlighted details before saving."
          : `${missing.length} required ${missing.length === 1 ? "detail is" : "details are"} still missing. See the checklist.`,
      );
      return;
    }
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
        employment_type: form.employment_type,
        bps: form.bps === "" ? null : Number(form.bps),
        personnel_number: form.personnel_number.trim() || null,
        appointment_date: form.appointment_date,
        posting_date: form.posting_date,
        qualification: form.qualification.trim(),
        specialization: form.specialization.trim() || null,
        council: council || null,
        council_number: council ? form.council_number.trim() || null : null,
        council_valid_until: council ? form.council_valid_until || null : null,
        duty_shift: hospital ? form.duty_shift || null : null,
        request_id: crypto.randomUUID(),
        reason: employee
          ? employee.complete
            ? "Updating employee information"
            : "Completing an employee record from the uploaded register"
          : "Registering an employee with complete information",
      });
      onSaved(employeeSchema.parse(await api("employee-save", input)));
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

  const sectionState = (id: SectionId) => {
    const own = checks.filter(([s]) => s === id);
    return own.every(([, , ok]) => ok) ? "done" : own.some(([, , ok]) => ok) ? "started" : "empty";
  };
  const show = (key: keyof FormState | "identity") =>
    tried || form[key as keyof FormState] ? errors[key] : undefined;

  return (
    <div className="staff-form">
      <div className="staff-form-main">
        <div className="staff-form-intro">
          <button className="live-text-link" onClick={onCancel} disabled={busy}>
            <ArrowLeft size={16} aria-hidden /> Back to staff list
          </button>
          <h2>
            {employee
              ? employee.complete
                ? `Edit ${employee.name}`
                : `Complete the record of ${employee.name}`
              : hospital
                ? "Add a hospital staff member"
                : "Add a school staff member"}
          </h2>
          <p>
            {institutionName}. Fields marked <em className="staff-required">required</em> must be
            filled in before saving.
            {employee && !employee.complete
              ? " This name came from the uploaded register; the details below were never in that file."
              : ""}
          </p>
        </div>

        {/* 1. Post */}
        <section className="panel att-section" id="staff-post" aria-labelledby="staff-post-h">
          <div className="staff-section-heading">
            <span className="staff-step">1</span>
            <div>
              <h3 id="staff-post-h">Post and designation</h3>
              <p>The designation decides which details are asked below.</p>
            </div>
          </div>
          <Field
            label="Designation"
            required
            wide
            hint={
              usable.length === 0
                ? undefined
                : "Only designations your supervising office has approved for this institution are listed."
            }
          >
            <select
              value={form.designation_id}
              disabled={usable.length === 0}
              onChange={(e) => set("designation_id", e.target.value)}
              aria-invalid={tried && form.designation_id === ""}
            >
              <option value="">Choose a designation</option>
              {byGroup.map(([category, list]) => (
                <optgroup key={category} label={category}>
                  {list.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.active && d.category_active ? "" : " (retired)"}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          {usable.length === 0 ? (
            <p className="att-error" role="alert">
              No designation has been approved for this institution yet. Ask your supervising office
              to add them under Designations before registering staff.
            </p>
          ) : (
            <p className="staff-lock">
              <Lock size={15} aria-hidden /> Need a designation that is not listed? Only your
              supervising office can add one. Institutions cannot create designations.
            </p>
          )}
          {chosen && (
            <div className="staff-chosen">
              <span>Staff group</span>
              <strong>{group ? groupLabels[group] : chosen.category_name}</strong>
              {fixedCouncil && (
                <small>
                  {chosen.name} must hold a current {fixedCouncil} registration.
                </small>
              )}
            </div>
          )}
        </section>

        {/* 2. Personal */}
        <section
          className="panel att-section"
          id="staff-personal"
          aria-labelledby="staff-personal-h"
        >
          <div className="staff-section-heading">
            <span className="staff-step">2</span>
            <div>
              <h3 id="staff-personal-h">Personal information</h3>
              <p>As printed on the CNIC.</p>
            </div>
          </div>
          <div className="staff-fields">
            <Field label="Full name" required>
              <input
                value={form.name}
                maxLength={200}
                autoComplete="off"
                placeholder={group === "doctor" ? "For example: Dr Ayesha Khan" : "Full name"}
                aria-invalid={tried && form.name.trim().length < 2}
                onChange={(e) => set("name", e.target.value)}
              />
            </Field>
            <Field label="Father’s name" required>
              <input
                value={form.father_name}
                maxLength={200}
                autoComplete="off"
                aria-invalid={tried && form.father_name.trim().length < 2}
                onChange={(e) => set("father_name", e.target.value)}
              />
            </Field>
            <Field
              label="Identity document"
              required
              hint="Use a B-Form only where there is no CNIC."
            >
              <div className="att-tabs staff-toggle" role="group" aria-label="Identity document">
                {(["cnic", "b_form"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={idType === t ? "is-active" : ""}
                    aria-pressed={idType === t}
                    onClick={() => setIdType(t)}
                  >
                    {t === "cnic" ? "CNIC" : "B-Form"}
                  </button>
                ))}
              </div>
            </Field>
            <Field
              label={idType === "cnic" ? "CNIC number" : "B-Form number"}
              required
              error={show("identity")}
              hint="13 digits, for example 12345-1234567-1"
            >
              <input
                value={idValue}
                inputMode="numeric"
                placeholder="12345-1234567-1"
                aria-invalid={Boolean(show("identity")) || (tried && !isValidIdentity(idValue))}
                onChange={(e) => set(idType, formatIdentity(e.target.value))}
              />
            </Field>
            <Field label="Date of birth" required error={show("dob")}>
              <input
                type="date"
                value={form.dob}
                max={today}
                aria-invalid={Boolean(show("dob")) || (tried && form.dob === "")}
                onChange={(e) => set("dob", e.target.value)}
              />
            </Field>
            <Field label="Gender" required>
              <div className="att-tabs staff-toggle" role="group" aria-label="Gender">
                {(["Male", "Female"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={form.gender === g ? "is-active" : ""}
                    aria-pressed={form.gender === g}
                    onClick={() => set("gender", g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </Field>
          </div>
        </section>

        {/* 3. Service */}
        <section className="panel att-section" id="staff-service" aria-labelledby="staff-service-h">
          <div className="staff-section-heading">
            <span className="staff-step">3</span>
            <div>
              <h3 id="staff-service-h">Service record</h3>
              <p>Terms of employment and posting at {institutionName}.</p>
            </div>
          </div>
          <div className="staff-fields">
            <Field label="Employment type" required>
              <select
                value={form.employment_type}
                aria-invalid={tried && form.employment_type === ""}
                onChange={(e) => set("employment_type", e.target.value)}
              >
                <option value="">Choose one</option>
                {employmentTypes.map((t) => (
                  <option key={t} value={t}>
                    {t === "Programme" ? "Programme or project post" : t}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Pay scale (BPS)"
              required={form.employment_type === "Regular"}
              hint={
                form.employment_type === "Regular"
                  ? "Required for a regular post."
                  : "Leave blank where no BPS applies."
              }
            >
              <select
                value={form.bps}
                aria-invalid={tried && form.employment_type === "Regular" && form.bps === ""}
                onChange={(e) => set("bps", e.target.value)}
              >
                <option value="">
                  {form.employment_type === "Regular" ? "Choose BPS" : "Not applicable"}
                </option>
                {Array.from({ length: 22 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    BPS-{n}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Personnel number"
              error={show("personnel_number")}
              hint="From the service book or HR record, if one has been issued."
            >
              <input
                value={form.personnel_number}
                maxLength={40}
                autoComplete="off"
                aria-invalid={Boolean(show("personnel_number"))}
                onChange={(e) => set("personnel_number", e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Date of first appointment" required error={show("appointment_date")}>
              <input
                type="date"
                value={form.appointment_date}
                max={today}
                aria-invalid={
                  Boolean(show("appointment_date")) || (tried && form.appointment_date === "")
                }
                onChange={(e) => set("appointment_date", e.target.value)}
              />
            </Field>
            <Field
              label="Posted to this institution on"
              required
              error={show("posting_date")}
              hint="The date this person joined this institution."
            >
              <input
                type="date"
                value={form.posting_date}
                min={form.appointment_date || undefined}
                max={today}
                aria-invalid={Boolean(show("posting_date")) || (tried && form.posting_date === "")}
                onChange={(e) => set("posting_date", e.target.value)}
              />
            </Field>
            {hospital && (
              <Field label="Usual duty shift" required wide>
                <div className="staff-shifts" role="group" aria-label="Usual duty shift">
                  {dutyShifts.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={form.duty_shift === s ? "is-active" : ""}
                      aria-pressed={form.duty_shift === s}
                      onClick={() => set("duty_shift", s)}
                    >
                      <strong>{s}</strong>
                      <small>{shiftHints[s]}</small>
                    </button>
                  ))}
                </div>
              </Field>
            )}
          </div>
        </section>

        {/* 4. Professional */}
        <section
          className="panel att-section"
          id="staff-professional"
          aria-labelledby="staff-professional-h"
        >
          <div className="staff-section-heading">
            <span className="staff-step">4</span>
            <div>
              <h3 id="staff-professional-h">Qualification and registration</h3>
              <p>
                {hospital
                  ? "Doctors need PMDC registration and nursing staff need PNMC registration."
                  : "The highest qualification and the subject taught."}
              </p>
            </div>
          </div>
          <div className="staff-fields">
            <Field
              label="Highest qualification"
              required
              hint={
                group
                  ? "Choose a suggestion or type the qualification."
                  : "Choose the designation first for suggestions."
              }
            >
              <input
                value={form.qualification}
                maxLength={200}
                list="staff-qualifications"
                aria-invalid={tried && form.qualification.trim().length < 2}
                onChange={(e) => set("qualification", e.target.value)}
              />
              <datalist id="staff-qualifications">
                {(group ? qualificationHints[group] : []).map((q) => (
                  <option key={q} value={q} />
                ))}
              </datalist>
            </Field>
            {specialization && (
              <Field label={specialization.label} hint={specialization.hint}>
                <input
                  value={form.specialization}
                  maxLength={200}
                  list="staff-specializations"
                  onChange={(e) => set("specialization", e.target.value)}
                />
                <datalist id="staff-specializations">
                  {specialization.options.map((q) => (
                    <option key={q} value={q} />
                  ))}
                </datalist>
              </Field>
            )}
            {hospital && (
              <>
                <Field
                  label="Registration council"
                  required={Boolean(fixedCouncil)}
                  hint={
                    fixedCouncil
                      ? `Set by the designation: every ${group === "doctor" ? "doctor" : "nurse"} must be registered with ${fixedCouncil}.`
                      : "Pharmacists, technicians and others: record a registration if they hold one."
                  }
                >
                  {fixedCouncil ? (
                    <input value={councilNames[fixedCouncil]} readOnly aria-readonly />
                  ) : (
                    <select value={form.council} onChange={(e) => set("council", e.target.value)}>
                      <option value="">No registration</option>
                      {councils.map((c) => (
                        <option key={c} value={c}>
                          {councilNames[c]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {council !== "" && (
                  <>
                    <Field
                      label="Registration number"
                      required
                      error={
                        !fixedCouncil && tried && form.council_number.trim() === ""
                          ? "Enter the registration number, or choose “No registration”."
                          : undefined
                      }
                    >
                      <input
                        value={form.council_number}
                        maxLength={60}
                        autoComplete="off"
                        aria-invalid={tried && form.council_number.trim().length < 2}
                        onChange={(e) => set("council_number", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="Registration valid until"
                      hint={
                        councilExpired ? undefined : "As shown on the registration certificate."
                      }
                      error={
                        councilExpired
                          ? "This registration has expired. Ask for the renewed certificate."
                          : undefined
                      }
                    >
                      <input
                        type="date"
                        value={form.council_valid_until}
                        onChange={(e) => set("council_valid_until", e.target.value)}
                      />
                    </Field>
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* 5. Contact */}
        <section className="panel att-section" id="staff-contact" aria-labelledby="staff-contact-h">
          <div className="staff-section-heading">
            <span className="staff-step">5</span>
            <div>
              <h3 id="staff-contact-h">Contact and address</h3>
              <p>Where this person can be reached in an emergency or for duty changes.</p>
            </div>
          </div>
          <div className="staff-fields">
            <Field label="Mobile number" error={show("mobile")}>
              <input
                value={form.mobile}
                inputMode="tel"
                placeholder="0300-1234567"
                maxLength={24}
                aria-invalid={Boolean(show("mobile"))}
                onChange={(e) => set("mobile", e.target.value)}
              />
            </Field>
            <Field label="Other contact details" hint="For example: a relative’s number.">
              <input
                value={form.additional_contact}
                maxLength={500}
                onChange={(e) => set("additional_contact", e.target.value)}
              />
            </Field>
            <Field label="Complete address" required wide>
              <textarea
                rows={2}
                value={form.address}
                maxLength={1000}
                placeholder="House, street, village or mohallah"
                aria-invalid={tried && form.address.trim().length < 5}
                onChange={(e) => set("address", e.target.value)}
              />
            </Field>
            <Field label="District" required>
              <input
                value={form.district}
                maxLength={100}
                aria-invalid={tried && form.district.trim().length < 2}
                onChange={(e) => set("district", e.target.value)}
              />
            </Field>
            <Field label="Tehsil" required>
              <input
                value={form.tehsil}
                maxLength={100}
                aria-invalid={tried && form.tehsil.trim().length < 2}
                onChange={(e) => set("tehsil", e.target.value)}
              />
            </Field>
          </div>
        </section>

        <div className="panel att-savebar staff-savebar">
          {error ? (
            <p className="att-error" role="alert">
              {error}
            </p>
          ) : (
            <p>
              {ready
                ? "Every required detail is complete."
                : `${done} of ${checks.length} required details complete.`}
            </p>
          )}
          <div className="att-dialog-actions">
            <button className="auth-secondary" disabled={busy} onClick={onCancel}>
              Cancel
            </button>
            <button
              className="auth-primary"
              disabled={busy || usable.length === 0}
              onClick={() => void save()}
            >
              <Check size={17} aria-hidden />
              {busy ? "Saving…" : employee ? "Save changes" : "Register staff member"}
            </button>
          </div>
        </div>
      </div>

      <aside className="panel staff-checklist" aria-label="Record checklist">
        <p className="page-eyebrow">Record checklist</p>
        <div className="staff-progress" aria-hidden>
          <span style={{ width: `${Math.round((done / checks.length) * 100)}%` }} />
        </div>
        <p className="staff-progress-label">
          <strong className="num">{done}</strong> of <span className="num">{checks.length}</span>{" "}
          required details
        </p>
        <ol>
          {sections.map(([id, title]) => {
            const state = sectionState(id);
            return (
              <li key={id} className={`is-${state}`}>
                <a href={`#staff-${id}`}>
                  {state === "done" ? (
                    <CheckCircle2 size={17} aria-hidden />
                  ) : (
                    <Circle size={17} aria-hidden />
                  )}
                  {title}
                  <span className="sr-only">
                    {state === "done" ? " (complete)" : " (details missing)"}
                  </span>
                </a>
                {state !== "done" && (
                  <ul>
                    {checks
                      .filter(([s, , ok]) => s === id && !ok)
                      .map(([, label]) => (
                        <li key={label}>{label}</li>
                      ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail view                                                         */
/* ------------------------------------------------------------------ */

function RecordBadge({ employee }: { employee: Employee }) {
  return employee.service_complete ? (
    <span className="att-status att-present">
      <IdCard size={16} aria-hidden /> Complete
    </span>
  ) : employee.complete ? (
    <span className="att-status att-leave">
      <FileWarning size={16} aria-hidden /> Service details missing
    </span>
  ) : (
    <span className="att-status att-unmarked">
      <AlertTriangle size={16} aria-hidden /> Name only
    </span>
  );
}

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
  const hospital = employee.kind === "hospital";
  const groups: [string, [string, string | null][]][] = [
    [
      "Post",
      [
        ["Designation", employee.designation],
        ["Staff group", employee.category],
        ["Institution", employee.institution_name],
      ],
    ],
    [
      "Personal information",
      [
        ["Father’s name", employee.father_name],
        [employee.b_form ? "B-Form number" : "CNIC number", employee.cnic ?? employee.b_form],
        ["Date of birth", showDate(employee.dob)],
        ["Gender", employee.gender],
      ],
    ],
    [
      "Service record",
      [
        ["Employment type", employee.employment_type],
        ["Pay scale", employee.bps === null ? null : `BPS-${employee.bps}`],
        ["Personnel number", employee.personnel_number],
        ["First appointment", showDate(employee.appointment_date)],
        ["Posted here on", showDate(employee.posting_date)],
        ...(hospital
          ? ([["Usual duty shift", employee.duty_shift]] as [string, string | null][])
          : []),
      ],
    ],
    [
      "Qualification and registration",
      [
        ["Highest qualification", employee.qualification],
        ["Speciality or subject", employee.specialization],
        ...(hospital
          ? ([
              [
                "Council registration",
                employee.council ? `${employee.council} · ${employee.council_number}` : null,
              ],
              ["Registration valid until", showDate(employee.council_valid_until)],
            ] as [string, string | null][])
          : []),
      ],
    ],
    [
      "Contact and address",
      [
        ["Mobile number", employee.mobile],
        ["Other contact details", employee.additional_contact],
        ["Complete address", employee.address],
        ["District", employee.district],
        ["Tehsil", employee.tehsil],
      ],
    ],
  ];
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="att-dialog staff-detail">
        <DialogTitle>{employee.name}</DialogTitle>
        <DialogDescription>
          {[employee.designation, employee.institution_name].filter(Boolean).join(" · ")}
        </DialogDescription>
        <RecordBadge employee={employee} />
        {!employee.complete && (
          <p className="att-note">
            This name came from the uploaded register and has no complete record yet. Fields the
            source file did not give are left blank and are never estimated.
          </p>
        )}
        {groups.map(([title, rows]) => (
          <section key={title}>
            <h3 className="staff-detail-title">{title}</h3>
            <dl className="live-detail-grid">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value ?? <span className="live-muted">Not recorded</span>}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <div className="att-dialog-actions">
          <button className="auth-secondary" onClick={onClose}>
            Close
          </button>
          {canManage && (
            <button className="auth-primary" onClick={onEdit}>
              <Pencil size={17} aria-hidden />
              {employee.service_complete
                ? "Edit information"
                : employee.complete
                  ? "Add service details"
                  : "Complete this record"}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Staff and employees — directory and form                            */
/* ------------------------------------------------------------------ */

export function EmployeeDirectory({ principal }: { principal: AccessContext }) {
  const queryClient = useQueryClient();
  const own = ownInstitution(principal);
  const [institution, setInstitution] = useState<string | null>(own?.tenant_id ?? null);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<StaffGroup | "">("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Employee | null>(null);
  const [editing, setEditing] = useState<Employee | null | "new">(null);
  const [notice, setNotice] = useState("");

  const list = useQuery({
    queryKey: ["employees", institution, search, group, page],
    queryFn: async () =>
      employeeListSchema.parse(
        await api(
          "employees?" +
            new URLSearchParams({
              ...(institution ? { institution } : {}),
              search,
              group,
              page: String(page),
            }),
        ),
      ),
    enabled: Boolean(institution),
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
  const summary = list.data?.summary;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;
  const kind: "school" | "hospital" =
    configuration.data?.kind ?? (own?.tenant_kind === "school" ? "school" : "hospital");
  const kindName = kind === "hospital" ? "health facility" : "school";

  if (!institution)
    return (
      <>
        <InstitutionPicker principal={principal} onSelect={setInstitution} />
      </>
    );

  const tab = editing ? "form" : "directory";
  return (
    <>
      {configuration.data && (
        <p className="staff-institution">
          <strong>{configuration.data.institution_name}</strong>
          <span>{kind === "hospital" ? "Health facility" : "School"}</span>
          {!own && (
            <button
              className="live-text-link"
              onClick={() => {
                setInstitution(null);
                setEditing(null);
                setPage(1);
              }}
            >
              Choose another institution
            </button>
          )}
        </p>
      )}
      {canManage && (
        <div className="att-tabs staff-tabs" role="tablist" aria-label="Staff and employees">
          <button
            role="tab"
            aria-selected={tab === "directory"}
            className={tab === "directory" ? "is-active" : ""}
            onClick={() => setEditing(null)}
          >
            <Users size={17} aria-hidden /> Staff list
            {summary && <span className="staff-tab-count num">{summary.total}</span>}
          </button>
          <button
            role="tab"
            aria-selected={tab === "form"}
            className={tab === "form" ? "is-active" : ""}
            onClick={() => {
              setNotice("");
              if (!editing) setEditing("new");
            }}
          >
            {editing && editing !== "new" ? (
              <>
                <Pencil size={17} aria-hidden /> Edit {editing.name}
              </>
            ) : (
              <>
                <UserPlus size={17} aria-hidden /> Add staff member
              </>
            )}
          </button>
        </div>
      )}

      {editing ? (
        configuration.isPending ? (
          <p className="live-loading">Loading approved designations…</p>
        ) : configuration.isError ? (
          <p className="att-error" role="alert">
            {configuration.error.message}
          </p>
        ) : (
          <StaffForm
            key={editing === "new" ? "new" : editing.id}
            institution={institution}
            institutionName={configuration.data.institution_name}
            kind={configuration.data.kind}
            employee={editing === "new" ? null : editing}
            designations={configuration.data.designations}
            onCancel={() => setEditing(null)}
            onSaved={(saved) => {
              setEditing(null);
              setNotice(
                `${saved.name} has been saved${saved.service_complete ? " with a complete record" : ""}.`,
              );
              refresh();
            }}
          />
        )
      ) : (
        <>
          {summary && (
            <div className="att-metrics staff-metrics">
              {[
                {
                  label: "Staff on record",
                  value: summary.total,
                  detail: `everyone listed at this ${kindName}`,
                  icon: Users,
                  tone: "sent",
                },
                {
                  label: "Complete records",
                  value: summary.complete,
                  detail: "identity and service details",
                  icon: CheckCircle2,
                  tone: "verified",
                },
                {
                  label: "Service details missing",
                  value: summary.partial,
                  detail: "registered before service details",
                  icon: ClipboardList,
                  tone: "pending",
                },
                {
                  label: "Name only",
                  value: summary.name_only,
                  detail: "from the uploaded register",
                  icon: AlertTriangle,
                  tone: "problem",
                },
              ].map((card) => (
                <section className={`panel att-metric att-tone-${card.tone}`} key={card.label}>
                  <card.icon aria-hidden />
                  <span>{card.label}</span>
                  <strong className="num">{card.value}</strong>
                  <p>{card.detail}</p>
                </section>
              ))}
            </div>
          )}
          <section className="panel staff-directory">
            <div className="staff-directory-tools">
              <div className="att-tabs" role="group" aria-label="Staff group">
                {(["", ...groupsFor(kind)] as const).map((g) => {
                  const count = g === "" ? summary?.total : summary?.groups[g];
                  if (g !== "" && !count && group !== g) return null;
                  return (
                    <button
                      key={g || "all"}
                      className={group === g ? "is-active" : ""}
                      aria-pressed={group === g}
                      onClick={() => {
                        setGroup(g);
                        setPage(1);
                      }}
                    >
                      {g === "" ? "All staff" : groupLabels[g]}
                      {count !== undefined && (
                        <span className="staff-tab-count num">{count ?? 0}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <form
                className="staff-search"
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearch(typed.trim());
                  setPage(1);
                }}
              >
                <label className="att-search">
                  <Search size={18} aria-hidden />
                  <span className="sr-only">Find a staff member</span>
                  <input
                    value={typed}
                    maxLength={100}
                    placeholder="Name, designation, CNIC or personnel number"
                    onChange={(e) => setTyped(e.target.value)}
                  />
                </label>
                <button className="auth-secondary" type="submit">
                  Search
                </button>
                {canManage && (
                  <button
                    type="button"
                    className="auth-primary"
                    onClick={() => {
                      setNotice("");
                      setEditing("new");
                    }}
                  >
                    <Plus size={18} aria-hidden /> Add staff member
                  </button>
                )}
              </form>
            </div>
            {notice && (
              <p className="live-success" role="status">
                <CheckCircle2 size={18} aria-hidden /> {notice}
              </p>
            )}
            {list.isError && (
              <p className="att-error" role="alert">
                {list.error.message}
              </p>
            )}
            {list.isPending ? (
              <p className="live-loading">Loading staff…</p>
            ) : rows.length === 0 ? (
              <div className="live-empty">
                <p>
                  {search || group
                    ? "No staff member matches this search."
                    : `No staff recorded for this ${kindName} yet.`}
                </p>
                {canManage && !search && !group && (
                  <button className="auth-primary" onClick={() => setEditing("new")}>
                    <UserPlus size={18} aria-hidden /> Add the first staff member
                  </button>
                )}
              </div>
            ) : (
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Designation</th>
                    <th>Service</th>
                    <th>Posted here</th>
                    {kind === "hospital" && <th>Shift</th>}
                    {kind === "hospital" && <th>Registration</th>}
                    <th>Record</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => {
                    const needs = requiredCouncil(e.attendance_category);
                    return (
                      <tr key={e.id}>
                        <td data-label="Name">
                          <button className="live-row-button" onClick={() => setOpen(e)}>
                            {e.name}
                          </button>
                          {e.father_name ? (
                            <small className="staff-sub">s/o {e.father_name}</small>
                          ) : null}
                        </td>
                        <td data-label="Designation">
                          {e.designation ?? "—"}
                          {e.category ? <small className="staff-sub">{e.category}</small> : null}
                        </td>
                        <td data-label="Service">
                          {e.employment_type ?? <span className="live-muted">Not recorded</span>}
                          {e.bps !== null && <small className="staff-sub num">BPS-{e.bps}</small>}
                        </td>
                        <td data-label="Posted here" className="num">
                          {showDate(e.posting_date) ?? <span className="live-muted">—</span>}
                        </td>
                        {kind === "hospital" && (
                          <td data-label="Shift">
                            {e.duty_shift ?? <span className="live-muted">—</span>}
                          </td>
                        )}
                        {kind === "hospital" && (
                          <td data-label="Registration">
                            {e.council ? (
                              <>
                                {e.council}
                                <small className="staff-sub num">{e.council_number}</small>
                              </>
                            ) : needs ? (
                              <span className="att-status att-absent">
                                <AlertTriangle size={15} aria-hidden /> {needs} missing
                              </span>
                            ) : (
                              <span className="live-muted">Not required</span>
                            )}
                          </td>
                        )}
                        <td data-label="Record">
                          <RecordBadge employee={e} />
                        </td>
                        <td data-label="Actions">
                          <div className="staff-row-actions">
                            <button className="auth-secondary" onClick={() => setOpen(e)}>
                              View
                            </button>
                            {canManage && (
                              <button
                                className="auth-secondary"
                                onClick={() => {
                                  setNotice("");
                                  setEditing(e);
                                }}
                              >
                                <Pencil size={15} aria-hidden />
                                {e.service_complete ? "Edit" : "Complete"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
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
        </>
      )}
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
        <InstitutionPicker principal={principal} onSelect={setInstitution} />
      </>
    );

  return (
    <>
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
