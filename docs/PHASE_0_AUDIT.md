# Phase 0 — Existing project audit

Audited 10 December 2026, before implementation. Baseline: `npm run check` passes all 61 tests in 12 files and TypeScript checking. No database connection or environment file is present in this checkout. No records have been migrated or modified.

## Architecture and persistence

React 19 and TypeScript run on TanStack Start / Router, Vite 8 and Nitro. `vite.config.ts` selects the Vercel preset; `vercel.json` uses Node 24 and `npm ci`. `src/server.ts` wraps SSR errors. `src/start.ts` preserves error and server-function CSRF middleware. Each SSR request receives its own QueryClient in `src/router.tsx`.

There is **no application database, SQL schema, Supabase SDK, real authentication, backend attendance API or Google Drive integration** at the audit baseline. `src/routes/login.tsx` selects a simulated officer role. Any visitor can change it; it is not a security boundary.

`src/lib/app-state.tsx` combines the reference data with in-browser report edits, attendance submissions, complaints, review decisions and simulated SMS receipts. `src/lib/workspace-storage.ts` validates the version-4 localStorage document (`nwdcms-workspace-v4`). It is browser-local, mutable by its owner, and has no authoritative cross-user audit trail. Preserve it as preview state; never import it as verified production attendance.

## Data inventory and provenance

| Entity                           | What actually exists                                                                                                                                                                                              | Migration decision                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schools                          | 950 source rows: 472 boys', 478 girls'; 870 functional, 70 non-functional, 10 closed. EMIS, name, level, geography, enrollment and teacher totals, named principal where stated, coordinates and closure remarks. | Import original source records with provenance; retain unknown values as null. Do not manufacture individual personnel from aggregate counts.       |
| Health facilities                | 330 source rows: 247 functional, 83 non-functional, including 19 security closures. Codes may be absent. Posts and services are nullable source fields.                                                           | Preserve every original row, including uncoded facilities and closed institutions.                                                                  |
| Named health staff               | 1,871 HR rows; 1,635 matched, 236 unmatched to a facility register row. Names, free-text designation and some contacts/reporting details are real.                                                                | Stage every row. Unmatched records need reconciliation before institutional access is granted; never drop or guess their placement.                 |
| School staff                     | Teacher totals and some principal names are source-backed. Other individual names, designations, personal numbers, BPS, employment and joining dates in `mock.ts` are simulated.                                  | Do not migrate the generated staff directory as authoritative personnel. Register or import verified individuals later.                             |
| Students                         | Aggregate enrollment is source-backed; individual names, identities, classes and histories are generated on demand.                                                                                               | Import aggregate source facts separately. Register verified individual students in Phase 3.                                                         |
| Doctors / nurses / support staff | Source HR names and free-text designations; extended profiles, duty rosters and additional derived fields are simulated.                                                                                          | Keep source values distinct from derived demonstration fields. Do not infer a missing person's gender from a facility section.                      |
| Offices and accounts             | Eleven hardcoded preview roles: DC, DEO male/female, DHO male/female and AC male/female for three sub-divisions. No office entity, credentials or memberships exist.                                              | Office records, roles, memberships and assignments must be configured explicitly in Supabase, not seeded from preview names.                        |
| Attendance and operations        | School staff marks/class totals, health shifts, 14/30-day histories, biometric/gate logs, patient daybooks, treatment, billing, budgets, complaints and review examples use seeded simulations.                   | Preserve in the preview. Do not convert these to historical official events or production statistics. Phase 1 introduces no new attendance records. |

The canonical generated registers are `src/data/schools-source.ts` and `src/data/health-source.ts`; their types live in `school-types.ts` and `health-types.ts`. Build scripts read the government files in `New Data/` and `Schools data/`. Regeneration is deliberate and is not part of this implementation.

Geography is North Waziristan → sub-division → tehsil → union council (health) / village (schools). `SUB_DIVISION_OF_TEHSIL` in `health-types.ts` is canonical. Current facility IDs use `SCH-<EMIS>` (fallback GF plus source serial) and `HF-<register code>` (source fallback when uncoded). Current staff IDs are sequential presentation IDs, not safe natural keys for a long-lived personnel import. Retain all original IDs as external references; use database UUIDs and a source-row identity for imports.

## Existing screens and workflows

| Routes                     | Existing behavior to preserve in preview                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                        | Reporting completeness, incoming feed, institution register, attendance/health/budget summaries and charts.                                            |
| `/schools`, `/schools/$id` | Search/filter/export/paginated register; source record, today's report, attendance history, generated students, staff attendance, institution profile. |
| `/health`, `/health/$id`   | Source facility register, shifts/staffing, patients, doctors, billing, attendance, institutional record and service checklists.                        |
| `/staff`, `/staff/$id`     | Personnel directory, posts/vacancies, absence exceptions, unmatched HR records, profile/history.                                                       |
| `/map`                     | Browser-only lazy Leaflet map of scoped facilities with known coordinates.                                                                             |
| `/inbox`                   | Report inspection, verification/rejection and payload/lifecycle views.                                                                                 |
| `/review`                  | Follow-ups, edits, assignments and resolution timeline.                                                                                                |
| `/complaints`              | Scoped complaint creation, updates and history.                                                                                                        |
| `/field-app`               | School/hospital journeys, roster marks, school totals, hospital shifts, offline saves, simulated SMS and app submissions.                              |
| `/login`                   | Public preview role selection, not authentication.                                                                                                     |

Shared UI includes responsive ledger tables, pagination, source annotations, status glyph + text + color, breadcrumb/navigation memory, filters, export/print, dialogs, toasts, theme and mobile drawer. Per-facility generated details are lazily cached; do not eagerly build them for all 1,280 institutions.

## Security and migration gaps

1. `inRoleScope` filters by department, sub-division and section only in the browser. It cannot enforce confidentiality, and section-derived filtering cannot replace explicit administrative assignments.
2. Legacy client assets contain source registers and simulated records. Putting a login in front of the legacy router would still publish those records as JavaScript. The authenticated build must use a separate router dependency graph that excludes the legacy routes/data, not merely hide their navigation.
3. Current mutations and history live in localStorage; their user names/times are not trusted. Never use this state as evidence of who recorded production attendance.
4. Some source rows lack institution codes or matching facilities. A staging area and reconciliation process are required before linking personnel to tenants.
5. No real historical attendance database was found. If one exists elsewhere, obtain a read-only export and schema before planning its import. Preserve original event times, source system, source IDs and raw records; do not merge by name alone.
6. The fixed 23 November 2026 reference clock belongs only to preview. Production record timestamps must be assigned by PostgreSQL; manually entered attendance times remain separate fields.

## Preservation and phased execution

Phase 1 adds an isolated Supabase authentication foundation. It does not rewrite the registers, localStorage key, mock generator, existing routes or historical examples. The default build remains the existing prototype; an explicit live build excludes those public data modules. Existing deployment must not be switched until database/RLS verification passes.

Lovable must own the database changes under `AGENTS.md`. The concrete schema/RPC/RLS handoff is `docs/PHASE_1_DATABASE_HANDOFF.md`. No migrations will be added or applied by this coding change. The first DC account must be provisioned in Supabase Auth with a matching active district membership; no default user or password is shipped.

After the live foundation passes its real-project role/RLS tests, proceed in order: Phase 2 institutions/offices/assignments and account administration; Phase 3 verified personnel; Phase 4 manual bulk attendance plus transactional correction/audit/soft-delete; Phase 5 actual-record reports; Phase 6 tenant-scoped Google Drive and deployment checks. Google Drive will hold attachments, never attendance rows; credentials and tenant folder resolution stay server-side.

For future imports, first create a read-only source manifest with SHA-256 hashes, row counts, original files/sheets/row numbers and import version. Stage without deleting anything, reconcile identifiers, validate counts/nulls and duplicate keys, review matching exceptions, and apply an idempotent transaction keyed by source identity. Preserve original JSON/metadata and create an import audit entry. No source assignment or office membership may be guessed from a name, gender or preview role.

The read-only file/hash baseline is now captured in `docs/source-data-manifest.json`; `npm run audit:data` verifies the 11 original/generated source files and source totals without invoking a generator or changing data. Original worksheet/row identity must additionally be recorded by the later import staging process.
