> Current update (14 December 2026): named daily attendance is implemented and migrations 1-6 are applied. See [DAILY_ATTENDANCE.md](DAILY_ATTENDANCE.md) for the current workflow, real-data limits and verification. Older phase descriptions below are historical; deployment remains pending.

# Phase 1 - Application foundation

The account database has since been implemented directly at the owner's request. For the current release, see [deployment and account operations](DEPLOYMENT_AND_ACCOUNTS.md). Verification and blockers below describe the earlier foundation state, not the current account rollout.

The newer username/password and delegated account-management implementation is recorded in [ACCOUNT_PROVISIONING_HANDOFF.md](ACCOUNT_PROVISIONING_HANDOFF.md). Its verification section records current checks; counts below describe the earlier foundation. Supabase activation remains pending.

## Completed locally

- Preserved the existing prototype, both generated government registers and browser-local preview history.
- Added a separate live TanStack/React router, retaining TypeScript, shared visual tokens and Vercel deployment.
- Added Supabase password sign-in, validated server sessions, HttpOnly cookie refresh, sign-out and a safe session endpoint. No public registration, seeded credentials or client role selection.
- Added strict database context validation and explicit-assignment permission checks. User metadata, browser storage and submitted roles cannot grant access.
- Added same-origin mutation checks, bounded request bodies, input validation, generic errors, no-store session responses and caller-scoped Supabase clients.
- Live home displays actual database memberships only. It does not display preview metrics, simulated biometric events or attendance.

## Changed areas

`src/lib/auth/` contains contracts, authorization, server configuration, caller-scoped Supabase, session verification and HTTP endpoints. `src/live/` contains the secure router, generated live route tree, context and safe page loader. `src/server.ts` dispatches live requests. `vite.config.ts` selects an isolated router at build time and rejects prototype data/routes or server modules entering live browser assets. Separate TypeScript projects check the two router registrations independently. `scripts/run-live.ts`, `scripts/smoke-live.ts`, `scripts/audit-source-data.ts`, package scripts, `.env.example`, shared CSS and security tests support operation and verification. The Phase 0 audit and database handoff document data preservation and required server/database controls.

## Running

The existing `npm run dev` / `npm run build` retain the prototype. `npm run dev:live -- --host 127.0.0.1 --port 8081` starts the separate authenticated workspace. `npm run build:live` emits Vercel output for live mode. Both build commands use `.vercel/output`; verify the build mode before deploying. Runtime environment changes cannot turn a prototype artifact into a safe live artifact.

Copy `.env.example` to an ignored local `.env` and enter the target project's server configuration there, or configure those values in the hosting environment. Use a matching local `APP_ORIGIN` only for development. In production HTTPS is required. Do not paste secrets into chat.

The live sign-in page disables submission when server configuration is missing. Missing RPC/schema, disabled profiles and missing memberships deny access. Supabase tokens stay in server-managed cookies; only the validated permission projection is serialized to the UI. Each request rechecks Auth and database membership.

## Verification performed

- `npm run check`: both TypeScript projects pass; 89 tests pass in 14 files (61 baseline tests plus 28 new authentication/authorization tests).
- Security tests cover district, office, school and hospital scopes; explicit assignments; view-only restrictions; disabled/mismatched users; untrusted role payloads; unavailable schema; CSRF; bounded bodies; generic credential errors; rate-limit feedback; private session responses; logout; actual Supabase SSR cookie serialization and forwarding refreshed tokens through SSR without a second refresh.
- `npm run build:live` and `npm run test:live`: emitted Vercel function passes eight route/status/cache checks. All three browser JavaScript assets exclude checked source-record markers and server configuration. The build also checks module dependencies to prevent prototype data or server-only modules entering the browser graph.
- `npm run build` and `npm run test:production`: preserved prototype passes 20 page URLs, asset checks, 404 handling, Node 24 and Vercel routing.
- `npm run audit:data`: SHA-256 hashes of all 11 source/register files match the read-only manifest; 950 schools, 330 facilities and 1,871 HR rows remain intact, including the 236 unmatched HR rows.
- Targeted ESLint checks pass. Sign-in inspected at desktop, 768px tablet and 390px mobile widths; no mobile horizontal overflow and submission remains disabled without configuration.
- `npm audit` still reports one pre-existing low-severity development dependency advisory for minimatch 11.0.9; its version is unchanged by this work. Resolve that release dependency before production approval.

## Database migrations and remaining work

**No database migrations applied or created in this repository.** Lovable must inspect the actual remote database, implement the additive foundation/RLS/RPC in `PHASE_1_DATABASE_HANDOFF.md`, provision the nominated DC account and configure Secrets. Neither a project connection nor credentials were available for real authentication/RLS testing at implementation time.

Phase 1 cannot be marked complete until those real-project tests pass. Application unit/endpoint/build tests use isolated fixtures and do not prove deployed PostgreSQL policies. Institution/account CRUD, personnel registration, attendance, corrections, exports and Drive are intentionally left for Phases 2–6 after that gate. No production deployment or source-data import has been performed.
