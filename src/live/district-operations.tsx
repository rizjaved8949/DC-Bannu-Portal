import { useState, type ReactNode } from "react";
import { ClipboardCheck, Inbox, Smartphone, BookOpen, Users } from "lucide-react";
import type { AccessContext } from "@/lib/auth/contracts";
import { AttendanceWorkspace } from "./attendance";
export function DistrictOperations({
  principal,
  view,
  institution,
  day,
  onDirty,
  savedReports,
}: {
  principal: AccessContext;
  view: "inbox" | "review" | "field-app";
  institution?: string | undefined;
  day?: string | undefined;
  onDirty: (v: boolean) => void;
  savedReports: ReactNode;
}) {
  const [tab, setTab] = useState("attendance");
  if (view === "field-app")
    return (
      <div className="att-stack">
        <section className="panel att-reference">
          <Smartphone />
          <div>
            <h2>Field reporting</h2>
            <p>
              Choose your institution below and mark daily attendance. A connection is required to
              load and save shared records.
            </p>
          </div>
          <div className="district-actions">
            <a className="auth-secondary" href="/?view=history">
              <BookOpen size={17} />
              Saved attendance
            </a>
            <a className="auth-secondary" href="/?view=names">
              <Users size={17} />
              Names for attendance
            </a>
          </div>
        </section>
        <AttendanceWorkspace
          principal={principal}
          view="attendance"
          institution={institution}
          day={day}
          onDirty={onDirty}
        />
      </div>
    );
  const tabs =
    view === "review"
      ? [
          { id: "attendance", label: "Attendance to check" },
          { id: "changes", label: "Change requests" },
          { id: "saved", label: "Earlier reports" },
        ]
      : [
          { id: "attendance", label: "Daily attendance" },
          { id: "saved", label: "Earlier reports" },
        ];
  return (
    <div className="att-stack">
      <section className="panel att-section">
        <div className="att-section-title">
          <div className="operations-title">
            {view === "review" ? <ClipboardCheck /> : <Inbox />}
            <div>
              <h2>{view === "review" ? "Items needing your attention" : "Institution reports"}</h2>
              <p>
                {view === "review"
                  ? "Check submitted attendance and requests to correct saved entries."
                  : "Open new attendance or read the earlier institutional summary reports."}
              </p>
            </div>
          </div>
        </div>
        <div
          className="att-tabs"
          aria-label={view === "review" ? "Review sections" : "Inbox sections"}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              aria-pressed={tab === t.id}
              className={tab === t.id ? "is-active" : ""}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>
      {tab === "saved" ? (
        savedReports
      ) : (
        <AttendanceWorkspace
          key={tab}
          principal={principal}
          view={tab === "changes" ? "changes" : view === "review" ? "review" : "history"}
          institution={institution}
          day={day}
          onDirty={onDirty}
        />
      )}
    </div>
  );
}
