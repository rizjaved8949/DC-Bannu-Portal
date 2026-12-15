# Final verification - 15 December 2026

The authenticated district management application remains separate from the simulated preview. Original source records, Auth user identities, memberships, assignments and attendance history are preserved.

## Login issue

- All 1,283 existing accounts received unique short passwords: an account label, an @ sign and five independent random digits. Labels are Dc, Male, Female, School and Hospital. Passwords have at least eight characters; Supabase password-policy and rate-limit settings remain enabled.
- All 1,283 passwords were checked against their actual Supabase Auth password hashes. The private exports were synchronized only after verification. The owner-authorized issue has a separate audit entry per account; passwords are absent from audit records.
- The new passwords were entered through the published website's browser login form for the DC, both offices, male/female schools, male/female hospitals and a DC-managed unclassified health facility. The account-type tabs remain guidance; every account must supply its own username and password.
- The accepted five-account website check passed (5/5). `npm run test:accounts:web` freshly verifies one DC, one Male Office, one Female Office, one school and one hospital account through the actual published website's form sign-in, HttpOnly cookies, verified session, protected page, exact register scope, own attendance roster, denied foreign institution access, sign-out and protected-session checks. The full-inventory run was stopped at the owner's request after 889 successful account checks and zero failures. An explicit `--all` opts into the longer inventory run.
- Future account creation and password resets use the same readable format.
- The private login directory contains all 1,283 verified username/password pairings, including all 950 schools and 330 health facilities. Root `output/` and `output/pdf/` copies are identical. The updated issue replaces the old passwords and PDFs.
- Output PDFs and private credential journals are excluded from Git and deployment. Previously tracked output PDFs were removed from tracking without deleting local copies. Published Git history was not rewritten.

## Control and workflow checks

| Area | Verification |
| --- | --- |
| Account-type tabs | All five tabs selected in the live browser; username/password login remains required |
| Navigation | All 19 primary sections opened, with expected headings and no workspace load error |
| Registers | Search, gender/reset filters, sorting, 10/20/50 row controls, first/previous/next/page selection and an actual CSV download |
| School records | All six record tabs opened in the live browser |
| Health records | All six record tabs and institution profile/asset/follow-up sections opened |
| Staff | Directory, posts/vacancies, absence/leave records and unmatched HR tabs opened |
| Account forms | Required-field validation, review, Back and close checked in the browser; Back now preserves input values |
| Responsive navigation | Fixed the drawer's inherited dialog centering offset. On the published site, all 19 mobile navigation links open the correct URL and page heading. Browser measurements place the drawer at x=0/y=0 on 390px phone and 768px tablet layouts |
| Account write controls | Create login, reset, activate/deactivate and office assignment tested with mocked HTTP responses, reviewed confirmation and actual isolated PostgreSQL permission/idempotency tests |
| Print/export | Print handler and CSV export controls tested in the UI suite; actual scoped CSV downloaded in the browser |
| Daily attendance | School staff plus class student and real hospital staff save/submit/review checked against real PostgreSQL, including incomplete-day rejection, approval, history and DC visibility; verification writes always rolled back |
| Attendance buttons | Confirm save/send, Go back, retry after failed save, name preview/edit/confirm, required class and reason, removal/restoration with version checking, and future-list archive exercised in component tests; hospital review/Undo also checked in the browser |
| Complaints | Institution picker, required fields, priority, review, Edit details preserving input and Cancel checked on the published website without creating a complaint; actual persistence, updates and RLS checked in isolated PostgreSQL |
| Data visibility | Every scoped register page checked against exact source rows, reconstructing grouped HR copies without losing source records |
| Filter accuracy | 18 combinations independently compared with source values for DC and office scopes |

No sample complaint, institution, student or attendance entry was committed to the production project during control testing. Potentially disruptive write controls were confirmed in isolated tests rather than changing active users during browser review.

## Automated checks

- Both TypeScript projects and 189 application tests pass.
- All nine additive migrations execute in the isolated PostgreSQL suite, including RLS, explicit assignments, stale-write rejection, reviewed changes and immutable history.
- Original-file audit passes: 950 schools, 330 health facilities, 1,871 HR rows and 11 unchanged source hashes.
- Real database verification confirms 1,283 active Auth mappings, 1,277 explicit office assignments and no incomplete administrative operation.
- Authenticated production build, browser bundle isolation and emitted-handler login checks pass. The Vercel build command remains `npm run build:live`.
- The drawer fix was deployed in `4353517`. The subsequent short-password format is applied to existing accounts and future creation/resets. Credential PDFs remain local and ignored.
- PDFs: 3-page sign-in guide and 102-page private directory. Every username/password pairing and every page's printable bounds verified; selected beginning/middle/end pages rendered with Poppler and visually reviewed. Layout review copies contain substituted sample passwords only; deliverable PDFs contain the real verified credentials.

The live clinical, billing and asset tabs explain when the government files do not supply records. Student enrollment and teacher totals are source aggregates; individual attendance names are real institution-maintained lists. No simulated totals or invented identities were imported to fill these gaps.
