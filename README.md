# NWDCMS

District monitoring prototype for North Waziristan: school reports, health shifts, staff attendance, facility infrastructure, report verification and offline reporting.

React 19, TypeScript, TanStack Start, Vite and Nitro. The reporting date is 23 November 2026.

## Attendance platform foundation

The existing prototype remains available with `npm run dev` / `npm run build`.
The separate authenticated application uses `npm run dev:live` / `npm run build:live`.
It excludes prototype data bundles and requires verified Supabase Auth plus active database memberships. The owner authorized direct Supabase administration on 14 December 2026. Additive migrations implement institution accounts, explicit office assignments, RLS and administrative audit without changing generated government registers. Lovable is not required.

See [the original source audit](docs/PHASE_0_AUDIT.md),
[current account operations and Vercel deployment](docs/DEPLOYMENT_AND_ACCOUNTS.md), and
[login instructions and the WhatsApp draft](docs/LOGIN_ACCESS.md).

Vercel selects the authenticated `build:live` build. Sign-in has DC, Male Office,
Female Office, School and Hospital categories, all requiring username and password.
The categories never grant a role. Local prototype `/login` directs to the secure
app on port 8081. The live workspace includes scoped district/office dashboards, school/health/staff
registers, daily report submission and review, office/account management and audit.
Individual attendance and personnel editing remain later workflows.

Use `npm run check`, `npm run verify:accounts:data`, `npm run test:accounts:live`,
`npm run audit:data`, `npm run build:live` and `npm run test:live` for validation.
`npm run pdf:logins` creates private account PDFs from actual saved credentials only;
private credentials, PDFs and `.env` are Git-ignored.

Named daily attendance is implemented separately from the uploaded reference registers. Schools add verified staff/student names once; matched hospital staff names are reused unchanged. See [DAILY_ATTENDANCE.md](docs/DAILY_ATTENDANCE.md) for the workflow, correction history, activation date and deployment checks.

## What the registers hold

Both registers are the district's own, copied from the source files in `New Data/` and
`Schools data/` by the two build scripts. Nothing in a register is estimated: a value a
source file does not give is `null` and shows as "Not given" or "Not stated".

| Register           | Count                                                                     | Source                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Schools            | 950 (472 boys', 478 girls'; 870 functional, 70 non-functional, 10 closed) | DEO(M) North Waziristan, _Pattern for Schools Data-DEO(M)-NW-28.11.2026-FNL.xlsx_, with coordinates for 805 of them         |
| Health facilities  | 330 (247 functional, 83 non-functional of which 19 on security grounds)   | DHO North Waziristan, _NWTD HEALTH FACILITY LIST …_ (sub-division sheets, functional posts and services, security closures) |
| Named health staff | 1,871 people, 1,635 attached to a register facility                       | the three sub-division HR returns (Miranshah, Mirali, Razmak)                                                               |

The district hierarchy is the one the DHO's returns use: **sub-division → tehsil → union
council** (health) or **village** (schools). Miranshah covers Miranshah, Ghulam Khan, Datta
Khel and Shawal; Mirali covers Mirali, Spinwam and Shewa; Razmak covers Razmak, Dossali and
Garyum.

Rebuild either register after the source files change:

```sh
python -I scripts/build_schools_data.py && npx prettier --write src/data/schools-source.ts
python -I scripts/build_health_data.py  && npx prettier --write src/data/health-source.ts
```

Each script prints what it wrote, including the DHO's own summary totals to check against,
and the HR facility names it could not match to a register row. Those unmatched rows are kept
in the portal under **Staff → HR rows without a register match**, so no person from the source
files is dropped.

What a facility does day to day — daily reports, duty rosters, attendance marks, patient
daybooks, billing, class splits, teacher names other than the principal — is a seeded
simulation (mulberry32, seed 2311) built on the real register figures, to show how live data
will appear. It is not an official district census. Role settings, reports, attendance changes, outbox entries and review decisions are saved in browser storage and survive refreshes. No backend, government database or real SMS provider is contacted. The frontend simulates the SMS gateway and automatic admin updates.

## Data entry forms

The [`Final Docs/`](Final%20Docs/) folder holds the manual twice: a PDF to print and a Word
file to edit. It is the paper side of the portal - 24 printable forms and 18
point-of-service slips covering every record the screens show, with who fills each one, how
often, which field accepts which value, and where it appears in the portal. It also carries
a daily routine of what every institution files each working day, the SMS coded formats,
the code lists, the checks the district server runs, and an index of every record type
against the form that fills it.

Both files come from one source, so they cannot disagree:

```sh
python -I scripts/build_forms_manual.py
```

The script refuses to build if an interface in `src/data/mock.ts` has no form, so a new
field cannot reach a screen without a form asking someone to write it down.

## Hardware needed to run it locally

[`Final Docs/`](Final%20Docs/) also holds a plain list of the equipment needed to run NWD
Connect on the district's own machines, at three levels: minimum, mid and advanced. It gives
each item, what it does and how many, with drawings of the cabinet, the network, the power
and the room. Regenerate it with:

```sh
python -I scripts/spec_figures.py        # redraw the diagrams
python -I scripts/build_hardware_list.py # PDF and Word, into Final Docs/
```

## Client presentation walkthrough

The primary screens use normal operational language. The **Workspace controls** button in the top bar contains presentation journeys, the saved outbox, background activity and the environment explanation. Use **Reset presentation** there to restore the starting records before a meeting.

1. Open **Overview**. The district register includes all 1,280 registered institutions, with reporting completeness shown separately. Open **Schools** or **Health facilities** to inspect any institution, including one with no daily report.
2. Open an institution's profile. Show its administrative record, full roster, capacity, asset register, monitoring schedule and follow-ups. **Create follow-up** creates an assigned review item; **Export profile** downloads its register fields.
3. Choose **Open field report**, or select a journey from Workspace controls. Every institution in the current role's scope is selectable. School forms include the full roster and all classes, including Classes 11–12 where applicable. Hospital forms include duty statuses, OPD, beds, service availability and handover notes.
4. Choose **No signal**, enter attendance and **Save on phone**. Refresh to demonstrate recovery of the saved report. Select **SMS only** when cellular SMS service is available. The entry moves through Sent to Received automatically when the simulated SMS gateway validates it. The institution record and admin inbox update without a manual acknowledgement action.
5. Follow **Track in reports inbox**, inspect the coded payload, parsed data, checks and lifecycle, then **Accept report**. The same submission updates the institution record, attendance, district metrics and review queue. Corrections are submitted as new revisions and earlier reports remain in the register.
6. Create an inspection follow-up or request a correction, assign its owner and close it with a note. Switch roles to show the district, departmental, section and sub-division views: a female officer sees girls' schools, mother and child centres and labour suits only, and an Assistant Commissioner sees one sub-division's tehsils. Refresh to show that decisions and role settings remain saved.
7. Open **Complaints → New complaint**, or **Raise complaint** on an institution profile. Filter the institution picker by tehsil, locality and type, select one institution or use **Select all matching** for a joint complaint across schools and health facilities. Enter details, priority and an assigned office. Filter the complaint register by area, locality, institution, type, status, priority, category or search; CSV exports the matching records. Open a complaint to record progress, reassignment or resolution with an action note. Complaints and their audit history survive refresh. Departmental roles see institutions in their scope; joint complaints crossing those scopes require district-wide authority to update.

Incoming background activity is paused initially so presentation figures stay stable. Manual reporting actions always update the interface. Start automatic activity from Workspace controls when wanted. Saved state synchronizes across open views in the same browser and origin. It is not a replacement for a shared production database.

## Usable field application

The **Field app** displays a mobile handset with live content inside its screen, an independent content scroller and fixed bottom navigation. It stays at phone width on desktop and adapts to narrow screens. Changing section or reporting step returns the screen content to the top.

Open **Field app → Open app view** for a focused interface without the portal navigation. It supports school and hospital administrators and uses the same institution and reporting state as the district portal. Its six sections are **Home**, **Report**, **My reports**, **Institution**, **Complaints** and **Help**. Direct examples are `/field-app?facility=SCH-64025&view=app` and `/field-app?facility=HF-806017&view=app`.

- **Home:** institution reporting status, outbox count, open review tasks, complaints and reporting shortcuts.
- **Report:** a usable four-step form with previous-step navigation. Unsent edits remain mounted while switching app sections. Save or send before refreshing or switching institution. **Show full journey** displays the four screens together for a client presentation; **Use step-by-step app** restores the normal form.
- **My reports:** institution-specific submissions and revisions, status and outbox filters, CSV export, receipt timestamps, SMS lifecycle, rejection reasons and acknowledgement controls. Select a connection before sending a saved report.
- **Institution:** registration details, reporting contact, hours, capacity, staff roster and current attendance, infrastructure checks, assets and monitoring dates.
- **Complaints:** register an institution complaint or open its progress, ownership and resolution record.
- **Help:** reporting instructions, status meanings, connection behavior, saving and correction guidance, staff mark definitions, role scope, privacy and simulator capabilities.

This is a responsive browser application, not a native Android package. Connectivity choices simulate delivery; no real SMS, GPS, camera or biometrics are used.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ff4691ed-2024-42bb-bb26-65ba7b9436d6).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development and validation

Use Node.js 24 and npm. `package-lock.json` is the dependency lockfile.

```sh
npm ci
npm run dev
```

```sh
npm run check
npm run build
npm run test:production
npm audit --audit-level=high
```

`check` runs TypeScript and the automated tests. `test:production` invokes the built Vercel function for every main page, facility and employee detail pages, query-string views, bundled assets and unknown-route handling. It takes the detail-page ids from the rendered listing pages, so it follows whatever the source files hold. Run the build before this check. GitHub Actions repeats these checks on pushes to `main` and pull requests.

## Deploy to Vercel

1. In Vercel, create a project and import `ZainAhm4d/DC-Portal-Bannu`.
2. Use the repository root, framework **TanStack Start**, production branch **main**, and Node.js **24.x**.
3. The checked-in `vercel.json` sets install command **npm ci** and build command **npm run build**. Leave the Output Directory override disabled; Nitro emits `.vercel/output`, including static assets and the SSR function.
4. Deploy. No environment variables, database or API keys are needed for this prototype.

Vercel's SSR routing supports opening and refreshing nested URLs such as `/schools/SCH-64025`, `/health/HF-806017`, `/staff/ST0145`, `/inbox?report=RPT-806025-20261123-010` and `/review?item=RV-1042`. School ids are `SCH-<EMIS code>` and health ids are `HF-<register facility code>`. After deployment, check these URLs as well as `/map` and `/field-app`. Leaflet loads only in the browser.

Standalone builds explicitly target Vercel. The existing Lovable configuration wrapper continues selecting its managed target inside Lovable. Keep the generated `.vercel/` directory and local environment files out of Git.

Deployment references: [Vercel's TanStack Start guide](https://vercel.com/kb/guide/deploy-a-tanstack-start-app-to-vercel) and [Nitro's Vercel provider](https://nitro.build/deploy/providers/vercel).

## No-internet reporting through SMS

The editable [client pitch presentation](docs/DCMS_Bannu_Client_Pitch.pptx) includes 20 slides, application screenshots, SMS delivery design, pilot acceptance, proposed delivery milestones and presenter notes. The expansion roadmap proposes Police as the next module, followed by other departments agreed with district teams. Those future modules are not implemented in the current frontend.

- **No Wi-Fi or mobile data, with cellular SMS service:** select **SMS only**. School attendance and class totals, hospital shift data, equipment state, complete handover notes and mobile complaints are encoded as SMS entries. Long text uses multiple SMS segments. The simulator automatically receives and validates queued messages after a short delay, updates the admin records, and records receipt. This runs even while background example activity is paused.
- **No cellular signal at all:** save on the device. Reports and complaint entries survive a refresh. Select **SMS only** when service returns to send them without internet. Saved-only complaints stay outside the admin register until receipt.
- **Admin visibility:** **Reports inbox → SMS reporting intake** shows each received report or complaint, institution, segment count and admin record link. The underlying institution metrics, staff attendance, services, handover notes and complaint register update from the same accepted entry.
- **Production solution:** an SMS-capable field sender (such as a permitted native mobile sender or user-initiated SMS composer), a cellular SMS gateway/number, inbound webhook and shared backend must receive, reassemble, validate and deduplicate entries. That backend updates the connected admin portal and sends an acknowledgement by SMS. The institution needs cellular SMS service, not Wi-Fi or mobile data. The admin service still needs a working server connection.
- SMS carries supported text and structured fields. It does not transport photos or file attachments. This frontend demonstrates the workflow locally and does not send chargeable messages or connect to a real carrier.
