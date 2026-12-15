import { useState } from "react";
import { BookOpen } from "lucide-react";
import type { AccessContext } from "@/lib/auth/contracts";
import { ReferenceRegister } from "./reference-register";
import { AttendanceWorkspace } from "./attendance";

export function Students({
  principal,
  institution,
  initialSearch,
  onDirty,
  dirty,
}: {
  principal: AccessContext;
  institution?: string | undefined;
  initialSearch: string;
  onDirty: (value: boolean) => void;
  dirty: boolean;
}) {
  const [tab, setTab] = useState(institution ? "names" : "enrollment");
  return (
    <div className="att-stack">
      <div className="att-tabs" aria-label="Student information">
        <button
          disabled={dirty}
          className={tab === "enrollment" ? "is-active" : ""}
          aria-pressed={tab === "enrollment"}
          onClick={() => setTab("enrollment")}
        >
          School enrollment totals
        </button>
        <button
          disabled={dirty}
          className={tab === "names" ? "is-active" : ""}
          aria-pressed={tab === "names"}
          onClick={() => setTab("names")}
        >
          Student names by class
        </button>
      </div>
      <section className="panel att-reference">
        <BookOpen />
        <div>
          <h2>Enrollment and daily attendance</h2>
          <p>
            The uploaded files give student totals for each school. Individual names are shown when
            the school adds its real students to the attendance list. Enrollment totals stay
            preserved.
          </p>
        </div>
      </section>
      {tab === "enrollment" ? (
        <ReferenceRegister
          principal={principal}
          kind="school"
          initialSearch={initialSearch}
          expandInsights
          onDirty={onDirty}
        />
      ) : (
        <AttendanceWorkspace
          principal={principal}
          institution={institution}
          view="names"
          initialType="student"
          onDirty={onDirty}
        />
      )}
    </div>
  );
}
