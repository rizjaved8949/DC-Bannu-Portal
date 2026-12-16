import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  DoorOpen,
  GraduationCap,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  School,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { AccessContext } from "@/lib/auth/contracts";
import { formatIdentity, isValidIdentity } from "@/lib/workspace/organization";
import {
  admissionNumberPattern,
  classSaveSchema,
  grades,
  guardianRelations,
  leavingReasons,
  schoolClassSchema,
  schoolClassesSchema,
  sectionPattern,
  studentListSchema,
  studentSaveSchema,
  studentSchema,
  studentStatusSchema,
  type SchoolClass,
  type SchoolClasses,
  type Student,
} from "@/lib/workspace/students";
import { InstitutionPicker } from "./attendance";
import { Field } from "./employees";
import { addYears, pakistanToday, showDate } from "./dates";

async function api(path: string, input?: unknown) {
  const r = await fetch("/api/workspace/" + path, {
    method: input === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: input === undefined ? {} : { "content-type": "application/json" },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const v = await r.json().catch(() => null);
  if (!r.ok) throw new Error(v?.message ?? "Could not load or save this record. Please retry.");
  return v;
}
const problem = (e: unknown) =>
  e instanceof z.ZodError
    ? (e.issues[0]?.message ?? "Please check every required field.")
    : (e as Error).message;

const ageOn = (dob: string | null, today: string) => {
  if (!dob) return null;
  let years = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  if (today.slice(5) < dob.slice(5)) years -= 1;
  return years;
};

/* ------------------------------------------------------------------ */
/* Opening and editing a class                                         */
/* ------------------------------------------------------------------ */

function ClassForm({
  data,
  current,
  onClose,
  onSaved,
}: {
  data: SchoolClasses;
  current: SchoolClass | null;
  onClose: () => void;
  onSaved: (saved: SchoolClass) => void;
}) {
  const [grade, setGrade] = useState<string>(current?.grade ?? "");
  const [section, setSection] = useState(current?.section ?? "");
  const [teacher, setTeacher] = useState(current?.class_teacher_id ?? "");
  const [room, setRoom] = useState(current?.room ?? "");
  const [capacity, setCapacity] = useState(current?.capacity ? String(current.capacity) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = grade ? `${grade}${section.trim() ? " " + section.trim().toUpperCase() : ""}` : "";
  const duplicate = data.classes.some((c) => c.id !== current?.id && c.name === name);
  const sectionBad = section.trim() !== "" && !sectionPattern.test(section.trim());
  const capacityNumber = Number(capacity);
  const capacityBad =
    capacity !== "" &&
    (!Number.isInteger(capacityNumber) || capacityNumber < 1 || capacityNumber > 150);
  const belowRoll = current && capacity !== "" && capacityNumber < current.students;

  const save = async (active: boolean) => {
    setBusy(true);
    setError("");
    try {
      const input = classSaveSchema.parse({
        institution_id: data.institution_id,
        class_id: current?.id ?? null,
        expected_version: current?.version ?? 0,
        grade,
        section: section.trim() ? section.trim().toUpperCase() : null,
        class_teacher_id: teacher || null,
        capacity: capacity === "" ? null : capacityNumber,
        room: room.trim() || null,
        active,
        request_id: crypto.randomUUID(),
        reason: current
          ? active
            ? "Updating the class details"
            : "Closing a class that is no longer taught"
          : "Opening a class for this school",
      });
      onSaved(schoolClassSchema.parse(await api("class-save", input)));
    } catch (e) {
      setError(problem(e));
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
      <DialogContent className="att-dialog staff-form school-dialog">
        <DialogTitle>{current ? `Edit ${current.name}` : "Open a new class"}</DialogTitle>
        <DialogDescription>
          {current
            ? "Renaming the class also renames it on the attendance list of every student in it."
            : "A class is a grade and, where the school has more than one, a section."}
        </DialogDescription>
        <div className="staff-fields">
          <Field label="Grade" required>
            <select value={grade} onChange={(e) => setGrade(e.target.value)}>
              <option value="">Choose a grade</option>
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Section"
            hint="For example: A, B or Blue. Leave blank for a single section."
            error={sectionBad ? "Use letters, numbers and spaces only." : undefined}
          >
            <input
              value={section}
              maxLength={20}
              aria-invalid={sectionBad}
              onChange={(e) => setSection(e.target.value)}
            />
          </Field>
          <Field
            label="Class teacher"
            wide
            hint={
              data.teachers.length === 0
                ? "No teacher is registered yet. Add teachers in Staff & employees first."
                : "Teachers registered in Staff & employees."
            }
          >
            <select value={teacher} onChange={(e) => setTeacher(e.target.value)}>
              <option value="">Not assigned yet</option>
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.designation ? ` — ${t.designation}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Room" hint="For example: Room 4 or Science lab.">
            <input value={room} maxLength={40} onChange={(e) => setRoom(e.target.value)} />
          </Field>
          <Field
            label="Seats"
            hint={belowRoll ? undefined : "How many students the room can hold."}
            error={
              capacityBad
                ? "Enter a number from 1 to 150."
                : belowRoll
                  ? `The class already has ${current.students} students.`
                  : undefined
            }
          >
            <input
              value={capacity}
              inputMode="numeric"
              maxLength={3}
              aria-invalid={capacityBad}
              onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
        </div>
        {name && (
          <p className={duplicate ? "att-error" : "staff-chosen"}>
            {duplicate ? (
              `This school already has ${name}.`
            ) : (
              <>
                <span>The class will appear as</span>
                <strong>{name}</strong>
              </>
            )}
          </p>
        )}
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        <div className="att-dialog-actions">
          {current?.active && (
            <button
              className="auth-secondary school-danger"
              disabled={busy || current.students > 0}
              title={current.students > 0 ? "Move the students to another class first." : undefined}
              onClick={() => void save(false)}
            >
              Close this class
            </button>
          )}
          {current && !current.active && (
            <button className="auth-secondary" disabled={busy} onClick={() => void save(true)}>
              Reopen this class
            </button>
          )}
          <button className="auth-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="auth-primary"
            disabled={busy || !grade || duplicate || sectionBad || capacityBad}
            onClick={() => void save(current?.active ?? true)}
          >
            <Check size={17} aria-hidden />
            {busy ? "Saving…" : current ? "Save class" : "Open class"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Admitting and editing a student — a full page, in four sections     */
/* ------------------------------------------------------------------ */

const blank = {
  class_id: "",
  admission_number: "",
  admission_date: "",
  previous_school: "",
  name: "",
  father_name: "",
  b_form: "",
  dob: "",
  gender: "",
  guardian_relation: "Father",
  guardian_name: "",
  guardian_cnic: "",
  guardian_mobile: "",
  address: "",
};
type FormState = typeof blank;
const sections = [
  ["class", "Class and admission"],
  ["student", "Student"],
  ["guardian", "Parent or guardian"],
  ["address", "Address"],
] as const;
type SectionId = (typeof sections)[number][0];

function StudentForm({
  data,
  student,
  defaultClass,
  onCancel,
  onSaved,
}: {
  data: SchoolClasses;
  student: Student | null;
  defaultClass: string | null;
  onCancel: () => void;
  onSaved: (saved: Student) => void;
}) {
  const [form, setForm] = useState<FormState>(
    student
      ? {
          class_id: student.class_id ?? "",
          admission_number: student.admission_number ?? "",
          admission_date: student.admission_date ?? "",
          previous_school: student.previous_school ?? "",
          name: student.name,
          father_name: student.father_name ?? "",
          b_form: student.b_form ?? "",
          dob: student.dob ?? "",
          gender: student.gender ?? "",
          guardian_relation: student.guardian_relation ?? "Father",
          guardian_name: student.guardian_name ?? "",
          guardian_cnic: student.guardian_cnic ?? "",
          guardian_mobile: student.guardian_mobile ?? "",
          address: student.address ?? "",
        }
      : { ...blank, class_id: defaultClass ?? "" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const set = (key: keyof FormState, value: string) =>
    setForm((f) => {
      const next = { ...f, [key]: value };
      // The father is usually the guardian: keep the guardian's name in step until changed.
      if (
        key === "father_name" &&
        f.guardian_relation === "Father" &&
        f.guardian_name === f.father_name
      )
        next.guardian_name = value;
      if (key === "guardian_relation" && value === "Father" && !f.guardian_name)
        next.guardian_name = f.father_name;
      return next;
    });

  const today = pakistanToday();
  const open = data.classes.filter((c) => c.active || c.id === form.class_id);
  const chosen = data.classes.find((c) => c.id === form.class_id) ?? null;
  const full =
    chosen?.capacity && chosen.id !== student?.class_id && chosen.students >= chosen.capacity;
  const age = ageOn(form.dob, today);

  const errors: Partial<Record<keyof FormState, string>> = {};
  if (form.dob) {
    if (form.dob > addYears(today, -2)) errors.dob = "A student must be at least 2 years old.";
    else if (form.dob < addYears(today, -30)) errors.dob = "Check the year of birth.";
  }
  if (form.admission_date) {
    if (form.admission_date > today)
      errors.admission_date = "The admission date cannot be in the future.";
    else if (form.dob && form.admission_date < addYears(form.dob, 2))
      errors.admission_date = "Admission must be at least 2 years after birth.";
  }
  if (form.admission_number && !admissionNumberPattern.test(form.admission_number.trim()))
    errors.admission_number = "Use letters, numbers, dashes or slashes.";
  if (form.b_form && !isValidIdentity(form.b_form))
    errors.b_form = "Enter 13 digits in the printed format 12345-1234567-1.";
  if (form.guardian_cnic && !isValidIdentity(form.guardian_cnic))
    errors.guardian_cnic = "Enter 13 digits in the printed format 12345-1234567-1.";
  if (form.guardian_mobile && form.guardian_mobile.replace(/\D/g, "").length < 7)
    errors.guardian_mobile = "Enter a complete mobile number.";

  const checks: [SectionId, string, boolean][] = [
    ["class", "Class", form.class_id !== ""],
    ["class", "Admission number", form.admission_number.trim() !== "" && !errors.admission_number],
    ["class", "Admission date", form.admission_date !== "" && !errors.admission_date],
    ["student", "Student’s name", form.name.trim().length >= 2],
    ["student", "Father’s name", form.father_name.trim().length >= 2],
    ["student", "Date of birth", form.dob !== "" && !errors.dob],
    ["student", "Gender", form.gender !== ""],
    ["guardian", "Guardian’s name", form.guardian_name.trim().length >= 2],
    ["address", "Home address", form.address.trim().length >= 5],
  ];
  const missing = checks.filter(([, , ok]) => !ok);
  const done = checks.length - missing.length;
  const optionalProblems = Boolean(errors.b_form || errors.guardian_cnic || errors.guardian_mobile);
  const ready = missing.length === 0 && !optionalProblems;
  const show = (key: keyof FormState) => (tried || form[key] ? errors[key] : undefined);
  const sectionState = (id: SectionId) => {
    const own = checks.filter(([s]) => s === id);
    return own.every(([, , ok]) => ok) ? "done" : own.some(([, , ok]) => ok) ? "started" : "empty";
  };

  const save = async () => {
    setTried(true);
    if (!ready) {
      setError(
        missing.length === 0
          ? "Please correct the highlighted details before saving."
          : `${missing.length} required ${missing.length === 1 ? "detail is" : "details are"} still missing. See the checklist.`,
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const input = studentSaveSchema.parse({
        institution_id: data.institution_id,
        person_id: student?.id ?? null,
        expected_version: student?.version ?? 0,
        class_id: form.class_id,
        name: form.name.trim(),
        father_name: form.father_name.trim(),
        b_form: form.b_form.trim() || null,
        dob: form.dob,
        gender: form.gender,
        admission_number: form.admission_number.trim().toUpperCase(),
        admission_date: form.admission_date,
        guardian_name: form.guardian_name.trim(),
        guardian_relation: form.guardian_relation,
        guardian_cnic: form.guardian_cnic.trim() || null,
        guardian_mobile: form.guardian_mobile.trim() || null,
        address: form.address.trim(),
        previous_school: form.previous_school.trim() || null,
        request_id: crypto.randomUUID(),
        reason: student
          ? student.complete
            ? student.class_id !== form.class_id
              ? "Moving the student to another class"
              : "Updating the student record"
            : "Completing a student added on the attendance list"
          : "Admitting a new student",
      });
      onSaved(studentSchema.parse(await api("student-save", input)));
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="staff-form">
      <div className="staff-form-main">
        <div className="staff-form-intro">
          <button className="live-text-link" onClick={onCancel} disabled={busy}>
            <ArrowLeft size={16} aria-hidden /> Back to students
          </button>
          <h2>
            {student
              ? student.complete
                ? `Edit ${student.name}`
                : `Complete the record of ${student.name}`
              : "Admit a student"}
          </h2>
          <p>
            {data.institution_name}. Fields marked <em className="staff-required">required</em> must
            be filled in before saving.
          </p>
        </div>

        <section className="panel att-section" id="student-class" aria-labelledby="student-class-h">
          <div className="staff-section-heading">
            <span className="staff-step">1</span>
            <div>
              <h3 id="student-class-h">Class and admission</h3>
              <p>As written in the school admission register.</p>
            </div>
          </div>
          {open.length === 0 ? (
            <p className="att-error" role="alert">
              This school has no open class yet. Open a class on the Classes tab first.
            </p>
          ) : null}
          <div className="staff-fields">
            <Field
              label="Class"
              required
              hint={
                student?.complete && student.class_id !== form.class_id
                  ? `Moving from ${student.class_name}. Attendance will list the student under the new class.`
                  : undefined
              }
              error={
                full
                  ? `${chosen?.name} is full (${chosen?.capacity} seats). You can still admit.`
                  : undefined
              }
            >
              <select
                value={form.class_id}
                aria-invalid={tried && form.class_id === ""}
                onChange={(e) => set("class_id", e.target.value)}
              >
                <option value="">Choose a class</option>
                {open.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.students}
                    {c.capacity ? `/${c.capacity}` : ""} students
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Admission number"
              required
              error={show("admission_number")}
              hint="The number in the admission register. It must be unique in this school."
            >
              <input
                value={form.admission_number}
                maxLength={30}
                autoComplete="off"
                aria-invalid={
                  Boolean(show("admission_number")) || (tried && !form.admission_number)
                }
                onChange={(e) => set("admission_number", e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Admission date" required error={show("admission_date")}>
              <input
                type="date"
                value={form.admission_date}
                max={today}
                aria-invalid={Boolean(show("admission_date")) || (tried && !form.admission_date)}
                onChange={(e) => set("admission_date", e.target.value)}
              />
            </Field>
            <Field label="Previous school" hint="Only for a student who transferred in.">
              <input
                value={form.previous_school}
                maxLength={200}
                onChange={(e) => set("previous_school", e.target.value)}
              />
            </Field>
          </div>
        </section>

        <section
          className="panel att-section"
          id="student-student"
          aria-labelledby="student-student-h"
        >
          <div className="staff-section-heading">
            <span className="staff-step">2</span>
            <div>
              <h3 id="student-student-h">Student</h3>
              <p>As written on the B-Form (Child Registration Certificate).</p>
            </div>
          </div>
          <div className="staff-fields">
            <Field label="Student’s full name" required>
              <input
                value={form.name}
                maxLength={200}
                autoComplete="off"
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
              label="Date of birth"
              required
              error={show("dob")}
              hint={age !== null && !errors.dob ? `Age today: ${age} years.` : undefined}
            >
              <input
                type="date"
                value={form.dob}
                max={today}
                aria-invalid={Boolean(show("dob")) || (tried && !form.dob)}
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
                    {g === "Male" ? "Boy" : "Girl"}
                  </button>
                ))}
              </div>
            </Field>
            <Field
              label="B-Form number"
              error={show("b_form")}
              hint="If the child has a B-Form. For example 12345-1234567-1."
            >
              <input
                value={form.b_form}
                inputMode="numeric"
                placeholder="12345-1234567-1"
                aria-invalid={Boolean(show("b_form"))}
                onChange={(e) => set("b_form", formatIdentity(e.target.value))}
              />
            </Field>
          </div>
        </section>

        <section
          className="panel att-section"
          id="student-guardian"
          aria-labelledby="student-guardian-h"
        >
          <div className="staff-section-heading">
            <span className="staff-step">3</span>
            <div>
              <h3 id="student-guardian-h">Parent or guardian</h3>
              <p>The person the school contacts about this student.</p>
            </div>
          </div>
          <div className="staff-fields">
            <Field label="Relation to the student" required>
              <select
                value={form.guardian_relation}
                onChange={(e) => set("guardian_relation", e.target.value)}
              >
                {guardianRelations.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Guardian’s name" required>
              <input
                value={form.guardian_name}
                maxLength={200}
                aria-invalid={tried && form.guardian_name.trim().length < 2}
                onChange={(e) => set("guardian_name", e.target.value)}
              />
            </Field>
            <Field label="Guardian’s CNIC" error={show("guardian_cnic")}>
              <input
                value={form.guardian_cnic}
                inputMode="numeric"
                placeholder="12345-1234567-1"
                aria-invalid={Boolean(show("guardian_cnic"))}
                onChange={(e) => set("guardian_cnic", formatIdentity(e.target.value))}
              />
            </Field>
            <Field label="Guardian’s mobile number" error={show("guardian_mobile")}>
              <input
                value={form.guardian_mobile}
                inputMode="tel"
                placeholder="0300-1234567"
                maxLength={24}
                aria-invalid={Boolean(show("guardian_mobile"))}
                onChange={(e) => set("guardian_mobile", e.target.value)}
              />
            </Field>
          </div>
        </section>

        <section
          className="panel att-section"
          id="student-address"
          aria-labelledby="student-address-h"
        >
          <div className="staff-section-heading">
            <span className="staff-step">4</span>
            <div>
              <h3 id="student-address-h">Address</h3>
              <p>Where the student lives.</p>
            </div>
          </div>
          <Field label="Home address" required wide>
            <textarea
              rows={2}
              value={form.address}
              maxLength={1000}
              placeholder="House, street, village or mohallah, tehsil"
              aria-invalid={tried && form.address.trim().length < 5}
              onChange={(e) => set("address", e.target.value)}
            />
          </Field>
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
              disabled={busy || open.length === 0}
              onClick={() => void save()}
            >
              <Check size={17} aria-hidden />
              {busy ? "Saving…" : student ? "Save changes" : "Admit student"}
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
                <a href={`#student-${id}`}>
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
/* Student record, leaving and re-admission                            */
/* ------------------------------------------------------------------ */

function StudentBadge({ student }: { student: Student }) {
  return student.status === "left" ? (
    <span className="att-status att-unmarked">
      <LogOut size={15} aria-hidden /> Left
    </span>
  ) : student.complete ? (
    <span className="att-status att-present">
      <CheckCircle2 size={15} aria-hidden /> On the roll
    </span>
  ) : (
    <span className="att-status att-leave">
      <AlertTriangle size={15} aria-hidden /> Name only
    </span>
  );
}

function StudentDetails({
  student,
  canManage,
  onEdit,
  onClose,
  onChanged,
}: {
  student: Student;
  canManage: boolean;
  onEdit: () => void;
  onClose: () => void;
  onChanged: (saved: Student, message: string) => void;
}) {
  const today = pakistanToday();
  const [leaving, setLeaving] = useState(false);
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = async (action: "leave" | "readmit") => {
    setBusy(true);
    setError("");
    try {
      const input = studentStatusSchema.parse(
        action === "leave"
          ? {
              person_id: student.id,
              expected_version: student.version,
              action,
              leaving_date: date,
              leaving_reason: reason,
              request_id: crypto.randomUUID(),
              reason: "Recording that the student left the school",
            }
          : {
              person_id: student.id,
              expected_version: student.version,
              action,
              request_id: crypto.randomUUID(),
              reason: "Re-admitting the student to the school",
            },
      );
      const saved = studentSchema.parse(await api("student-status", input));
      onChanged(
        saved,
        action === "leave"
          ? `${saved.name} has been marked as left. The record is kept.`
          : `${saved.name} is back on the roll of ${saved.class_name}.`,
      );
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  };
  const age = ageOn(student.dob, today);
  const groups: [string, [string, string | null][]][] = [
    [
      "Class and admission",
      [
        ["Class", student.class_name],
        ["Admission number", student.admission_number],
        ["Admission date", showDate(student.admission_date)],
        ["Previous school", student.previous_school],
      ],
    ],
    [
      "Student",
      [
        ["Father’s name", student.father_name],
        ["Date of birth", student.dob ? `${showDate(student.dob)} (age ${age})` : null],
        ["Gender", student.gender === "Male" ? "Boy" : student.gender === "Female" ? "Girl" : null],
        ["B-Form number", student.b_form],
      ],
    ],
    [
      "Parent or guardian",
      [
        [
          "Guardian",
          student.guardian_name ? `${student.guardian_name} (${student.guardian_relation})` : null,
        ],
        ["Guardian’s CNIC", student.guardian_cnic],
        ["Guardian’s mobile", student.guardian_mobile],
        ["Home address", student.address],
      ],
    ],
    ...(student.status === "left"
      ? ([
          [
            "Leaving",
            [
              ["Left on", showDate(student.leaving_date)],
              ["Reason", student.leaving_reason],
            ],
          ],
        ] as [string, [string, string | null][]][])
      : []),
  ];
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="att-dialog staff-detail">
        <DialogTitle>{student.name}</DialogTitle>
        <DialogDescription>
          {[student.class_name, student.admission_number && `Admission ${student.admission_number}`]
            .filter(Boolean)
            .join(" · ")}
        </DialogDescription>
        <StudentBadge student={student} />
        {!student.complete && (
          <p className="att-note">
            This name was added on the attendance list and has no complete record yet.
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
        {leaving && (
          <section className="school-leaving staff-form">
            <h3 className="staff-detail-title">Mark as left</h3>
            <p>The record is kept. The student leaves the attendance list from the next day.</p>
            <div className="staff-fields">
              <Field label="Last day at school" required>
                <input
                  type="date"
                  value={date}
                  min={student.admission_date ?? undefined}
                  max={today}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field label="Reason" required>
                <select value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Choose a reason</option>
                  {leavingReasons.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </section>
        )}
        {error && (
          <p className="att-error" role="alert">
            {error}
          </p>
        )}
        <div className="att-dialog-actions">
          {leaving ? (
            <>
              <button className="auth-secondary" disabled={busy} onClick={() => setLeaving(false)}>
                Back
              </button>
              <button
                className="auth-primary"
                disabled={busy || !reason || !date}
                onClick={() => void change("leave")}
              >
                <LogOut size={17} aria-hidden /> {busy ? "Saving…" : "Confirm leaving"}
              </button>
            </>
          ) : (
            <>
              <button className="auth-secondary" onClick={onClose}>
                Close
              </button>
              {canManage && student.complete && student.status === "current" && (
                <button className="auth-secondary" onClick={() => setLeaving(true)}>
                  <LogOut size={17} aria-hidden /> Mark as left
                </button>
              )}
              {canManage && student.status === "left" && student.complete && (
                <button
                  className="auth-secondary"
                  disabled={busy}
                  onClick={() => void change("readmit")}
                >
                  <RotateCcw size={17} aria-hidden /> Re-admit
                </button>
              )}
              {canManage && student.status === "current" && (
                <button className="auth-primary" onClick={onEdit}>
                  <Pencil size={17} aria-hidden />
                  {student.complete ? "Edit or move class" : "Complete this record"}
                </button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Classes & students page                                             */
/* ------------------------------------------------------------------ */

type Tab = "students" | "classes" | "form";

export function SchoolStudents({ principal }: { principal: AccessContext }) {
  const queryClient = useQueryClient();
  const own = principal.memberships.find((m) => m.tenant_kind === "school");
  const [institution, setInstitution] = useState<string | null>(own?.tenant_id ?? null);
  const [tab, setTab] = useState<Tab>("students");
  const [classFilter, setClassFilter] = useState<string>("");
  const [status, setStatus] = useState<"current" | "left" | "incomplete">("current");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Student | null>(null);
  const [editing, setEditing] = useState<Student | null>(null);
  const [classEditing, setClassEditing] = useState<SchoolClass | "new" | null>(null);
  const [notice, setNotice] = useState("");

  const classes = useQuery({
    queryKey: ["school-classes", institution],
    queryFn: async () =>
      schoolClassesSchema.parse(await api("school-classes?institution=" + institution)),
    enabled: Boolean(institution),
  });
  const list = useQuery({
    queryKey: ["students", institution, classFilter, status, search, page],
    queryFn: async () =>
      studentListSchema.parse(
        await api(
          "students?" +
            new URLSearchParams({
              institution: institution ?? "",
              class: classFilter,
              status,
              search,
              page: String(page),
            }),
        ),
      ),
    enabled: Boolean(institution),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["students"] });
    void queryClient.invalidateQueries({ queryKey: ["school-classes"] });
  };

  if (!institution)
    return <InstitutionPicker principal={principal} onlyKind="school" onSelect={setInstitution} />;

  const data = classes.data;
  const canManage = Boolean(data?.can_manage);
  const summary = list.data?.summary;
  const rows = list.data?.rows ?? [];
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;
  const openClasses = data?.classes.filter((c) => c.active) ?? [];
  const startAdmission = () => {
    setNotice("");
    setEditing(null);
    setTab("form");
  };

  return (
    <>
      {data && (
        <p className="staff-institution">
          <strong>{data.institution_name}</strong>
          <span>School</span>
          {!own && (
            <button
              className="live-text-link"
              onClick={() => {
                setInstitution(null);
                setTab("students");
                setClassFilter("");
                setPage(1);
              }}
            >
              Choose another school
            </button>
          )}
        </p>
      )}
      <div className="att-tabs staff-tabs" role="tablist" aria-label="Classes and students">
        <button
          role="tab"
          aria-selected={tab === "students"}
          className={tab === "students" ? "is-active" : ""}
          onClick={() => setTab("students")}
        >
          <Users size={17} aria-hidden /> Students
          {summary && <span className="staff-tab-count num">{summary.current}</span>}
        </button>
        <button
          role="tab"
          aria-selected={tab === "classes"}
          className={tab === "classes" ? "is-active" : ""}
          onClick={() => setTab("classes")}
        >
          <School size={17} aria-hidden /> Classes
          {data && <span className="staff-tab-count num">{openClasses.length}</span>}
        </button>
        {canManage && (
          <button
            role="tab"
            aria-selected={tab === "form"}
            className={tab === "form" ? "is-active" : ""}
            onClick={() => (tab === "form" ? undefined : startAdmission())}
          >
            {editing ? (
              <>
                <Pencil size={17} aria-hidden /> Edit {editing.name}
              </>
            ) : (
              <>
                <UserPlus size={17} aria-hidden /> Admit a student
              </>
            )}
          </button>
        )}
      </div>

      {notice && tab !== "form" && (
        <p className="live-success school-notice" role="status">
          <CheckCircle2 size={18} aria-hidden /> {notice}
        </p>
      )}
      {classes.isError && (
        <p className="att-error" role="alert">
          {classes.error.message}
        </p>
      )}

      {tab === "form" && data ? (
        <StudentForm
          key={editing?.id ?? "new"}
          data={data}
          student={editing}
          defaultClass={classFilter || null}
          onCancel={() => {
            setEditing(null);
            setTab("students");
          }}
          onSaved={(saved) => {
            setNotice(
              editing
                ? `${saved.name}'s record has been saved (${saved.class_name}).`
                : `${saved.name} has been admitted to ${saved.class_name}.`,
            );
            setEditing(null);
            setTab("students");
            refresh();
          }}
        />
      ) : tab === "classes" ? (
        <section className="panel staff-directory">
          <div className="school-classes-head">
            <div>
              <h2>Classes</h2>
              <p className="live-muted">
                Each class appears on the daily attendance list. Students are admitted into a class.
              </p>
            </div>
            {canManage && (
              <button className="auth-primary" onClick={() => setClassEditing("new")}>
                <Plus size={18} aria-hidden /> Open a class
              </button>
            )}
          </div>
          {classes.isPending ? (
            <p className="live-loading">Loading classes…</p>
          ) : !data || data.classes.length === 0 ? (
            <div className="live-empty">
              <BookOpen aria-hidden />
              <p>No class has been opened yet.</p>
              {canManage && (
                <button className="auth-primary" onClick={() => setClassEditing("new")}>
                  <Plus size={18} aria-hidden /> Open the first class
                </button>
              )}
            </div>
          ) : (
            <div className="school-class-grid">
              {data.classes.map((c) => {
                const fill = c.capacity
                  ? Math.min(100, Math.round((c.students / c.capacity) * 100))
                  : null;
                return (
                  <article
                    key={c.id}
                    className={`panel school-class${c.active ? "" : " is-closed"}`}
                  >
                    <header>
                      <div>
                        <h3>{c.name}</h3>
                        <p>
                          {c.class_teacher
                            ? `Class teacher: ${c.class_teacher}`
                            : "No class teacher yet"}
                        </p>
                      </div>
                      {!c.active && <span className="att-status att-unmarked">Closed</span>}
                    </header>
                    <p className="school-class-count">
                      <strong className="num">{c.students}</strong>
                      {c.capacity ? (
                        <span className="num"> / {c.capacity} seats</span>
                      ) : (
                        " students"
                      )}
                    </p>
                    {fill !== null && (
                      <div className={`staff-progress${fill >= 100 ? " is-full" : ""}`} aria-hidden>
                        <span style={{ width: `${fill}%` }} />
                      </div>
                    )}
                    <p className="school-class-meta">
                      <span className="num">{c.boys}</span> boys ·{" "}
                      <span className="num">{c.girls}</span> girls
                      {c.room ? (
                        <>
                          {" "}
                          · <DoorOpen size={14} aria-hidden /> {c.room}
                        </>
                      ) : null}
                    </p>
                    <div className="staff-row-actions">
                      <button
                        className="auth-secondary"
                        onClick={() => {
                          setClassFilter(c.id);
                          setStatus("current");
                          setPage(1);
                          setTab("students");
                        }}
                      >
                        <Users size={15} aria-hidden /> Students
                      </button>
                      {canManage && (
                        <button className="auth-secondary" onClick={() => setClassEditing(c)}>
                          <Pencil size={15} aria-hidden /> Edit
                        </button>
                      )}
                      {canManage && c.active && (
                        <button
                          className="auth-secondary"
                          onClick={() => {
                            setClassFilter(c.id);
                            startAdmission();
                          }}
                        >
                          <UserPlus size={15} aria-hidden /> Admit
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {summary && (
            <div className="att-metrics staff-metrics">
              {[
                {
                  label: "Students on the roll",
                  value: summary.current,
                  detail: `in ${openClasses.length} open classes`,
                  icon: GraduationCap,
                  tone: "sent",
                },
                {
                  label: "Boys",
                  value: summary.boys,
                  detail: "currently enrolled",
                  icon: Users,
                  tone: "verified",
                },
                {
                  label: "Girls",
                  value: summary.girls,
                  detail: "currently enrolled",
                  icon: Users,
                  tone: "verified",
                },
                {
                  label: "Left the school",
                  value: summary.left,
                  detail: "records kept",
                  icon: LogOut,
                  tone: "pending",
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
              <div className="school-filters">
                <div className="att-tabs" role="group" aria-label="Student status">
                  {(
                    [
                      ["current", "On the roll"],
                      ["incomplete", "Name only"],
                      ["left", "Left"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      className={status === value ? "is-active" : ""}
                      aria-pressed={status === value}
                      onClick={() => {
                        setStatus(value);
                        setPage(1);
                      }}
                    >
                      {label}
                      {summary && (
                        <span className="staff-tab-count num">
                          {value === "current"
                            ? summary.current
                            : value === "left"
                              ? summary.left
                              : summary.incomplete}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <label className="att-field school-class-filter">
                  <span className="sr-only">Class</span>
                  <select
                    value={classFilter}
                    onChange={(e) => {
                      setClassFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All classes</option>
                    {data?.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.active ? "" : " (closed)"}
                      </option>
                    ))}
                  </select>
                </label>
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
                  <span className="sr-only">Find a student</span>
                  <input
                    value={typed}
                    maxLength={100}
                    placeholder="Name, father’s name, admission number or B-Form"
                    onChange={(e) => setTyped(e.target.value)}
                  />
                </label>
                <button className="auth-secondary" type="submit">
                  Search
                </button>
                {canManage && (
                  <button type="button" className="auth-primary" onClick={startAdmission}>
                    <UserPlus size={18} aria-hidden /> Admit a student
                  </button>
                )}
              </form>
            </div>
            {list.isError && (
              <p className="att-error" role="alert">
                {list.error.message}
              </p>
            )}
            {list.isPending ? (
              <p className="live-loading">Loading students…</p>
            ) : rows.length === 0 ? (
              <div className="live-empty">
                <GraduationCap aria-hidden />
                <p>
                  {search || classFilter || status !== "current"
                    ? "No student matches these filters."
                    : openClasses.length === 0
                      ? "Open a class first, then admit students into it."
                      : "No student has been admitted yet."}
                </p>
                {canManage && !search && status === "current" && (
                  <button
                    className="auth-primary"
                    onClick={() =>
                      openClasses.length === 0 ? setClassEditing("new") : startAdmission()
                    }
                  >
                    {openClasses.length === 0 ? (
                      <>
                        <Plus size={18} aria-hidden /> Open the first class
                      </>
                    ) : (
                      <>
                        <UserPlus size={18} aria-hidden /> Admit the first student
                      </>
                    )}
                  </button>
                )}
              </div>
            ) : (
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Admission no.</th>
                    <th>Class</th>
                    <th>Gender</th>
                    <th>Age</th>
                    <th>Guardian</th>
                    <th>Record</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Student">
                        <button className="live-row-button" onClick={() => setOpen(s)}>
                          {s.name}
                        </button>
                        {s.father_name ? (
                          <small className="staff-sub">s/o or d/o {s.father_name}</small>
                        ) : null}
                      </td>
                      <td data-label="Admission no." className="num">
                        {s.admission_number ?? <span className="live-muted">—</span>}
                      </td>
                      <td data-label="Class">{s.class_name ?? "—"}</td>
                      <td data-label="Gender">
                        {s.gender === "Male" ? "Boy" : s.gender === "Female" ? "Girl" : "—"}
                      </td>
                      <td data-label="Age" className="num">
                        {ageOn(s.dob, pakistanToday()) ?? "—"}
                      </td>
                      <td data-label="Guardian">
                        {s.guardian_name ?? <span className="live-muted">Not recorded</span>}
                        {s.guardian_mobile && (
                          <small className="staff-sub num">{s.guardian_mobile}</small>
                        )}
                      </td>
                      <td data-label="Record">
                        <StudentBadge student={s} />
                      </td>
                      <td data-label="Actions">
                        <div className="staff-row-actions">
                          <button className="auth-secondary" onClick={() => setOpen(s)}>
                            View
                          </button>
                          {canManage && s.status === "current" && (
                            <button
                              className="auth-secondary"
                              onClick={() => {
                                setNotice("");
                                setEditing(s);
                                setTab("form");
                              }}
                            >
                              <Pencil size={15} aria-hidden />
                              {s.complete ? "Edit" : "Complete"}
                            </button>
                          )}
                        </div>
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
        </>
      )}

      {open && (
        <StudentDetails
          key={open.id + open.version}
          student={open}
          canManage={canManage}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
            setTab("form");
          }}
          onChanged={(saved, message) => {
            setOpen(null);
            setNotice(message);
            refresh();
            void saved;
          }}
        />
      )}
      {classEditing && data && (
        <ClassForm
          data={data}
          current={classEditing === "new" ? null : classEditing}
          onClose={() => setClassEditing(null)}
          onSaved={(saved) => {
            setClassEditing(null);
            setNotice(
              classEditing === "new"
                ? `${saved.name} has been opened.`
                : saved.active
                  ? `${saved.name} has been saved.`
                  : `${saved.name} has been closed.`,
            );
            refresh();
          }}
        />
      )}
    </>
  );
}
