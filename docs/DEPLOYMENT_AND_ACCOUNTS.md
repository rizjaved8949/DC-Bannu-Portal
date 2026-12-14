> Current update (14 December 2026): named daily attendance is implemented and migrations 1-6 are applied. See [DAILY_ATTENDANCE.md](DAILY_ATTENDANCE.md) for the current workflow, real-data limits and verification. Older phase descriptions below are historical; deployment remains pending.

# Account administration and Vercel deployment

The owner authorized direct Supabase administration on 14 December 2026. Lovable is not required. The six additive migrations under `supabase/migrations/` implement the account database, active memberships, explicit office assignments, RLS, account reservations and append-only administrative audit. Previously generated government registers are preserved.

## Accounts

The initial allocation is one DC account (`nwd-dc`), two administrative office accounts (`male-office`, `female-office`), 950 school accounts and 330 health-facility accounts. Each receives a different cryptographically generated password. Source-based usernames are mapped in the ignored onboarding manifest. Actual issued credentials are saved only under ignored `private/credentials/`; do not commit them or include them in frontend assets.

The DC creates additional offices and office accounts. Offices create/reset/activate accounts only for explicitly assigned institutions. Source classification never grants access by itself. The initial DC allocation persists 717 male-office assignments and 560 female-office assignments. Three facilities with unspecified classification stay under DC review; their own institutional accounts remain valid. Incompatible assignments to gender-scoped offices are rejected in PostgreSQL too.

The initial credentials are in the private master PDF; distribute each institution only its own details. Passwords are returned once by creation/reset. They cannot be read back from Supabase. Regenerate the private PDF from locally saved credentials only, and update its entries after any subsequent reset.

## Local operations

Keep `.env` ignored. It contains the existing server origin/project keys, a server Auth-admin key and a local-only PostgreSQL migration connection. Never print those values into logs or paste them into documentation.

```sh
npm run db:preflight
npm run db:apply
npm run bootstrap:dc -- --apply
npm run prepare:accounts
npm run dev:live -- --host 127.0.0.1 --port 8081
npm run activate:district -- --apply
npm run provision:institutions -- --apply
```

These are setup commands, not instructions to recreate existing accounts. Applied migrations are checksum-checked. Bootstrap refuses to replace an existing credential file or account. Source import and office setup are idempotent. To append only missing institution accounts to an existing private credential CSV, use `npm run provision:institutions -- --apply --resume`. Do not reset existing passwords just to rerun setup.

Validation and PDFs:

```sh
npm run check
npm run verify:accounts:data
npm run test:accounts:live
npm run audit:data
npm run pdf:logins
npm run build:live
npm run test:live
```

`test:database` runs the actual SQL on an isolated PostgreSQL engine with test Auth stubs and roles. `verify:accounts:data` checks the remote source payloads, confirmed active account mappings, exact assignment counts, pending operations and institution RLS. `test:accounts:live` uses saved real passwords through the actual HTTP login/session/logout endpoints for DC, both offices and school/hospital samples; it checks out-of-scope denial. No real passwords are reset by those checks.

## Upload to Vercel

Deploy the repository after the account checks pass. `vercel.json` selects `npm run build:live`; never upload a prototype `npm run build` artifact as the authenticated release.

Configure these four **server** environment variables in Vercel, copying the existing project values privately:

| Variable                    | Production value/source                            |
| --------------------------- | -------------------------------------------------- |
| `APP_ORIGIN`                | `https://nwdconnect.vercel.app`                    |
| `SUPABASE_URL`              | Existing matching project URL from local `.env`    |
| `SUPABASE_PUBLISHABLE_KEY`  | Existing project publishable key from local `.env` |
| `SUPABASE_SERVICE_ROLE_KEY` | Existing server Auth-admin key from local `.env`   |

No `VITE_*` secret variables. `DATABASE_URL` is used only for local migrations and verification; the Vercel application does not need it. Private PDFs, source onboarding files, credential exports and `.env` remain outside Git. Keep the local development `APP_ORIGIN` unchanged so the local app keeps working.

After deployment, verify the public `/login` page requires username and password, sign in with an issued account, check role isolation and sign out. The account database is shared with the verified local app. This task does not itself deploy or push code.

## Release scope

This release provides named daily attendance, one-time verified staff/student registration, class lists, manual arrival/leaving times, review before saving, complete-day submission, scoped incoming attendance, dated history and audited corrections with approval. Uploaded registers and earlier reports remain available separately. The old aggregate/patient-total submission endpoint is retired. The secure workspace keeps account management, explicit institution assignments and immutable administrative audit. Google Drive is outside this attendance release; there are no register/PDF/file uploads in the user interface. No simulated preview attendance was imported. See [DAILY_ATTENDANCE.md](DAILY_ATTENDANCE.md) for the exact workflow and real-source roster limits.

The main browser sign-in was tested against the real DC account. A Node 24/Nitro proxied-Request forwarding error found during testing was corrected by reconstructing the authorized read request from its URL, method and refreshed headers. Sessions remain HttpOnly and permissions are rechecked server-side.

## Verified rollout result - 14 December 2026

All 1,283 accounts were created successfully: DC 1, offices 2, schools 950 and health facilities 330. Bulk provisioning reported zero failures. The remote verification confirmed every account mapping is active, the internal Auth identifier is confirmed, all 1,280 source payloads exactly match the reviewed register, all 1,277 expected office assignments exist, there are no pending account operations, and real institution RLS isolates its own row. Source preservation still matches all 11 audited file hashes.

Both TypeScript projects, 137 unit/endpoint/UI tests and the isolated PostgreSQL security tests passed. The live build and eight emitted route/cache checks passed, including exclusion of source data and server configuration from browser assets. The emitted Vercel handler was also tested with a real DC password: login, Secure HttpOnly cookies, authenticated SSR workspace and logout passed. The real browser displayed the DC dashboard and school directory with 20 rows per page; phone layout had no horizontal overflow.

The private master PDF has 101 pages and includes all 1,283 issued usernames and unique saved passwords, checked by text extraction and page-bound validation. Its cover, first institution page, middle page and final page were visually reviewed. The separate shareable sign-in guide has two pages and no passwords. Neither PDF nor any credential export is tracked by Git. The code has not been pushed or deployed; configure Vercel's four server variables before uploading this account-management release.

## Dashboard and incoming-data access

Migration 3 enables scoped operational data. The DC dashboard covers all 950 schools, 330 health facilities and 1,871 named health staff, including the 236 unmatched HR source rows. Offices see only their explicit assignments: Male 472 schools/245 facilities; Female 478 schools/82 facilities. Staff read access follows the same institutional assignments; unmatched staff stay DC-only. Institution users can read only their own records and reports. The original 1,871 HR source payloads are preserved exactly.

`/api/workspace/` and `/api/attendance/` endpoints validate the verified session, filters, record scope and strict response shapes. PostgreSQL independently applies scope checks and RLS. Summary data refreshes every 30 seconds. Reports are append-only submissions; authorized DC/office reviews record a decision and mandatory reason in the audit trail. Daily totals are aggregate institutional figures; they are not invented person-level attendance history.

The register upload/import controls have been removed from the user interface. Existing source data is already onboarded; optional future maintenance import stays an authorized operator task. Office creation and gender filters offer Male/Female only. The three source facilities whose classification is missing remain unchanged and DC-managed; missing gender is displayed as Not recorded, never guessed.

The live browser verified district-wide counts, female-office-only counts, Male/Female controls, no file-upload controls, pagination, and the responsive navigation drawer at 390px and 768px. The SQL tests cover cross-office report denial, authorized submission/review, idempotent submissions, original report retention and latest-daily coverage. Real password checks additionally verify dashboard/register scope for DC, both offices, school and hospital accounts, including a source facility with missing classification. No fake report was inserted into the live project during testing.

To load or verify original HR data as an operator: `npm run sync:health-staff -- --apply`; the command authenticates as the DC using a publishable-key caller session. It preserves source rows and stops on conflicts; it does not create staff user accounts or estimate missing values. The runtime does not use service-role access for record queries.

Staff names also open a read-only profile with all supplied HR details, including reporting line, jurisdiction and job description where recorded. These details use the same institution/personnel scope checks; unrecorded values stay unstated.
