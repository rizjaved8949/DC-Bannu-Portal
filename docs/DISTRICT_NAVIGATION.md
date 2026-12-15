# District management and attendance navigation

Updated 15 December 2026. The authenticated app includes the original primary sections alongside the attendance portal. DC and office accounts still open the management dashboard by default. Verified memberships and explicit institution assignments continue to determine all data access.

| Section | Live view | What it opens |
| --- | --- | --- |
| District / office dashboard | `overview` | Original government register totals and department/area summaries |
| Facilities & map | `map` | Searchable, paginated school/health registers with pins at recorded coordinates |
| Schools | `schools` | Original school records and complete supplied details |
| Health facilities | `health` | Original facility records, staffing posts and service details |
| Staff | `staff` | Uploaded HR profiles and current attendance name lists |
| Students | `students` | Original school enrollment totals and real class-based student name lists; school scopes only |
| Uploaded information | `records` | Original registers and reference figures |
| Administrative offices | `offices` | District office records; DC only |
| Reports inbox | `inbox` | Daily attendance and earlier institution reports in separate sections |
| Review queue | `review` | Submitted attendance awaiting checking, correction requests, and earlier reports |
| Complaints | `complaints` | Scoped complaint registration, progress, resolutions and immutable history |
| Field app | `field-app` | Mobile-friendly attendance marking and saved-record/name-list shortcuts |
| Attendance dashboard | `attendance-dashboard` | Actual daily attendance progress |
| Mark attendance | `attendance` | Per-person daily marking, reviewed saving and complete-day submission |
| Names for attendance | `names` | One-time verified staff/student lists |
| Daily records | `history` | Dated attendance, including saved work in progress |
| Change requests | `changes` | Correction requests and decisions |
| Earlier totals | `reports` | Preserved earlier aggregate reports |
| Account management | `accounts` | Existing delegated account administration |

Views use `/?view=...`; sidebar links and the mobile drawer share the same navigation. The management/attendance dashboard switch stays available above the page content. School and hospital accounts keep their own institution scope and attendance landing page.

The map displays the same bounded page of institutions as its register. Missing coordinates remain missing; no locations are estimated. Leaflet loads only after client mount. Public map images use the canonical HTTPS tile URL and an origin-only referrer, preserving private institution paths. Attribution remains visible. See the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/).

Reports inbox reads the existing attendance and earlier-report APIs. The review queue uses the submitted-only reader, returning only records with `state=submitted` and `review_state=received`; it excludes drafts and checked records before pagination. Its default date range includes the attendance activation date or the latest 93 days, whichever is later. Correction requests remain separately searchable by status.

Migration 7 adds complaint records and immutable version history, plus the focused review reader. It does not modify source records, attendance marks, memberships or assignments. Complaint reads use institution read scope; registration and progress updates require institution management permission. DC and managing offices can record complaints only within their existing scope; institutional/view-only accounts can read their own complaints. Writes are authenticated, same-origin, bounded, validated and idempotent. Updates require a reason and expected version; resolving a complaint also requires a resolution explanation. Direct table writes and anonymous RPC execution are denied. No simulated preview complaints were imported.

Field app reuses the verified per-person attendance flow. A network connection is required for loading and saving shared records; no offline/SMS delivery is represented as having occurred.

Checks include `npm run check` (TypeScript, application tests, actual SQL on isolated PostgreSQL), `npm run build:live`, `npm run test:live`, the emitted-handler real login/read check, and browser review of the map, inbox, review queue, complaint form and field reporting. UI review did not save fake complaints or attendance to Supabase. Private review screenshots remain ignored by Git and deployment uploads.
# Reference layout restoration — 15 December 2026

The local `Refrence of old dashboard ui layout and data/screenshots/` folder is the visual reference. The authenticated district and office workspaces now use its register overview, status board, register banner, colored measures, department snapshots, area charts, detailed ledgers and full institution record tabs. The Attendance dashboard remains a separate primary tab. The reference folder is excluded from Vercel uploads.

Schools and health registers support sub-division, tehsil, Male/Female, source category, source status, name/code/location/principal search, sorting and bounded 10/20/50 row pagination. Source details have bookmarkable URLs with `institution` and `recordTab`. CSV exports contain only the current authorized page and neutralize spreadsheet formulas. Print/PDF uses the browser print dialog; there is no upload control.

Migration 8 adds two read-only, explicitly scoped register readers. Both verify an active access context and `can_access`; HR reads require `personnel.read`. Unmatched HR rows remain district-only. Snapshots and filter choices are derived only from authorized institutions. Existing sources, reports, attendance, memberships and assignments are not modified by this migration.

Reference screenshots include simulated patient counts, budgets, shift allocations, billing, assets and school pupil identities. These are not government source data. Corresponding tabs remain available with a clear explanation when records were not supplied. Student and teacher source figures remain aggregate totals; named daily attendance is separate. Post vacancies are computed only for rows where both sanctioned and filled values are known. Missing figures stay missing.

All supplied source fields are visible in institution profiles and employee details, including source row/section, original category wording, tehsil certainty, HR facility codes and original job descriptions. Additional fields receive readable labels instead of being silently dropped. Source coordinates retain their precision. Staff includes a School staffing & heads section for the supplied teacher totals and principal names.

`python scripts/verify-register-visibility.py` reads every 50-row page for the DC and both offices, verifies unique complete coverage against exact source records, and checks that office rows match only explicit assignments. It runs in a read-only transaction. `python scripts/verify-attendance-database.py` exercises both a school teacher and a class student, incomplete-day rejection, complete submission, approval, review, DC visibility and a real source-linked hospital employee, always rolling back test writes.

## Filter accuracy and repeated source rows

Migration 9 adds read-only display projections while retaining the original readers for compatibility. Dashboard employee figures use the same institution filters as the school/health counts. Changing department preserves gender and area selections; category is cleared because the two departments use different categories. While filters change, a skeleton replaces the previous figures. Zero results remain zero; missing source totals remain unknown. Filtered views do not mix in the unfiltered earlier report feed.

The HR directory groups rows only when all source fields except the source row number are identical within the same district and institution. The current files have 1,871 HR rows, representing 1,870 distinct source profiles, including one exact repeated profile in two source rows. All original row identifiers and row numbers remain available in the grouped profile. Similar names with different institutions or details remain separate; school EMIS codes and supplied hospital codes are unique. These are source profiles, not a verified unique-person headcount. Attendance identities, records and approval rules are unchanged.

The default district overview includes 1,634 distinct linked HR profiles from 1,635 linked rows. The 236 unmatched rows remain available to the DC in the HR matching section and are not added to filtered institution employee counts. Uploaded information labels the raw total as HR source rows. Repeated overview metrics were reduced, and department panels now explain source completeness.

`python scripts/verify-register-filters.py` independently calculates 18 combinations of department, gender, geography, category, status, institution search and empty results from the preserved source files and compares them with the scoped display readers. The all-page visibility check reconstructs every grouped HR source copy and verifies exact coverage with no lost source rows. Staff search and geography filters also update its linked/unmatched figures together.

