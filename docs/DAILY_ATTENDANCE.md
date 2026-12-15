# Daily attendance and uploaded information

Implemented on 14 December 2026. Database migrations 5 and 6 are applied to the configured Supabase project. Vercel publication is separate and has not been performed.

Updated 15 December 2026: NWD Connect is a **District Management System**. DC and office accounts land on the restored management dashboard, showing original school, student, teacher, health, staff, operational and area figures. The **Attendance dashboard** is a separate module at `/?view=attendance-dashboard`. Officers see the same management screens with their existing assigned scope. All uploaded records remain accessible in the district registers; attendance does not replace their figures. School and hospital accounts still land in the attendance module and can open their own management overview. No database records, permissions or attendance workflows were changed for this dashboard restoration.

## What users see

- **Attendance dashboard:** a count of real people marked, Present, Absent, other statuses, and institutions that sent a complete day. Work not marked never becomes an absence automatically.
- **Names for attendance:** one-time registration of actual staff or students. Schools group students by class/section. Health facilities use all staff categories. Names are reused each day.
- **Mark attendance:** choose the institution (automatic for its own login), date, staff/students and class. Mark Present, Absent, Late, Leave, Half day, On duty or Holiday. Optional arrival/leaving times are entered manually. Overnight leaving requires an explicit next-day choice. Recording timestamps come from the server separately.
- **Review & save:** check names and choices before committing a page. Bulk Present affects only people on the visible page who have neither saved attendance nor an unsaved choice. Lists load at most 20 people; searches and page changes do not create unbounded scrolling. Unsaved choices block filters and trigger a discard confirmation for app navigation/sign-out.
- **Send attendance:** available only after every eligible person in the institution has saved attendance and no correction is pending. This includes both school staff and students. A roster with no names cannot be sent. Server checks completion again under a lock and rejects stale totals.
- **Daily records:** dated history, including work in progress. Authorized DC/office users can open the individual names and check sent records or explain a needed correction. Date ranges are bounded to 93 days; pages contain at most 20 daily records.
- **Change requests:** after a day has been sent, institutional corrections require an explanation and office/DC approval. The original mark stays visible until approval. Officers with correction permission can correct scoped records directly with a reason. Changed records need checking again. Every mark version retains before/after values, actor, reason and server timestamp. The DC can remove and restore attendance entries without destroying history.
- **Uploaded information:** preserved government school/facility/HR payloads and original totals. Earlier aggregate reports remain readable under Earlier totals; the old aggregate submission endpoint is retired. There are no PDF/register/file-upload inputs in the user interface. Daily attendance does not edit uploaded records or their enrollment totals.

## Real names versus source totals

The original register has 950 schools, 330 health facilities, 1,871 named health staff and 80,730 students in the available enrollment totals. These are reference figures. Only 1,635 HR names have explicit, verified facility links; those names are copied into attendance rosters unchanged. The other 236 HR rows remain available to the DC in the original staff register. We do not guess their facility or employment status.

The school source files do not contain full individual student/staff lists. No simulated preview people or attendance were imported. School users or authorized officers add verified names once. New names become eligible from the day they are registered; no past enrollment/attendance is invented. A person marked as having left remains on today's list and in all older records, then leaves future lists from tomorrow. Do not recreate departed people to change past attendance.

Attendance begins on the feature activation date stored in the database; new marks cannot be dated before activation or after the current Pakistan date. Dates do not use the prototype's fixed November reporting clock.

## Access and persistence

The DC sees all district source information and incoming attendance, including saved work not yet sent. An office sees only explicitly assigned institutions. Institution accounts see their own records. New attendance RPCs use authenticated caller sessions, verified active database memberships, explicit assignments and RLS. UI choices and gender never grant access. The service-role key is not used to query attendance.

New tables are additive and private: attendance people, days, marks, immutable versions, immutable submission snapshots, correction requests and activation settings. No original source payload or earlier report is rewritten. Optimistic versions, expected day timestamps, transaction locks and idempotency keys protect saves, sends and approvals. Only the server/database supplies actor identity and scope. Direct client table writes and anonymous RPC calls are denied.

## Verification

`npm run check` runs both TypeScript projects, application tests and the isolated PostgreSQL suite. `python scripts/verify-attendance-database.py` checks the actual PostgreSQL project's exact linked source names, per-person save, sent-day correction approval and cross-office RLS inside a transaction that always rolls back all verification writes. `npm run test:accounts:live` checks authenticated HTTP attendance reads and scope for eight representative district/office/school/health accounts without saving attendance. `npm run verify:accounts:data` checks original payload equality, accounts and assignments; `npm run audit:data` verifies original file hashes.

Live-browser review covered preserved source totals, real hospital staff names, the save-review dialog without confirming test attendance, school student setup, desktop, 768px tablet and 390px phone, including navigation and horizontal-overflow checks. Test attendance and students were not committed to Supabase.

Build the authenticated application with `npm run build:live`, then `npm run test:live`. Deploy that artifact to Vercel using the existing server environment and production `APP_ORIGIN`. Do not publish a prototype build. No new production secret variable is required by named attendance.
