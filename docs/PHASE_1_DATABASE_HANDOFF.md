# Phase 1 - original database specification

The owner replaced the Lovable-only workflow on 14 December 2026. The current database is implemented directly in `supabase/migrations/`; see [deployment and account operations](DEPLOYMENT_AND_ACCOUNTS.md). The original proposal below is retained as design history.

**Status: proposed contract, not an applied migration.** Username sign-in and account administration now extend this foundation: see [the current provisioning handoff](ACCOUNT_PROVISIONING_HANDOFF.md), which supersedes the earlier invitation/email and deferred account-administration sections below. The repository has no connected Supabase project. `AGENTS.md` reserves schema changes and Secrets for Lovable. Give Lovable this specification against the existing project; ask it to inspect any remote schema and data before choosing additive migrations. No resets, destructive migrations, guessed institutions, preview users, sample passwords or attendance seeding are authorized by this handoff.

## Foundation schema

Use UUID primary keys, `timestamptz` creation/update times assigned by PostgreSQL, foreign keys and explicit active status. Preserve existing remote records/tables if present. Names below describe the required logical entities; the RPC below is the stable application boundary.

| Entity               | Required fields and constraints                                                                                                                                                                                                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| District tenants     | `id`, `kind = district`, `district_id = id`, name, active. DC authority is limited to the district(s) explicitly granted to that user.                                                                                                                                                                                                       |
| Other tenants        | `id`, `kind` office/school/hospital, `district_id` referencing a district tenant, name, active. Store institution code, address, geography, classification and original source identity as nullable attributes where applicable. Code uniqueness must be scoped by district and institution type and must not merge uncoded records by name. |
| User profiles        | `user_id` referencing `auth.users`, `display_name`, `enabled` (default false). Users cannot change enabled status or permissions.                                                                                                                                                                                                            |
| Roles                | `id`, unique role code, name. Role definitions are database-managed, not taken from user metadata or the preview role list.                                                                                                                                                                                                                  |
| Role capabilities    | Unique `(role_id, capability)`. Capability values are the thirteen strings in `src/lib/auth/contracts.ts`. No wildcard permissions.                                                                                                                                                                                                          |
| Memberships          | User, tenant and role foreign keys, active; unique `(user_id, tenant_id, role_id)`. A district membership may only target a district tenant. Use composite foreign keys/constraints so district and tenant identities agree.                                                                                                                 |
| Office assignments   | Explicit office and institution foreign keys, district, active; unique office/institution pair. Only office → school/hospital, within the same district. Classification is descriptive, never an authorization shortcut. Assignment capabilities are explicit and intersect the officer's membership capabilities.                           |
| Administrative audit | Immutable actor, action, target, old/new values, reason and database timestamp for provisioning, role/membership, activation and assignment changes. Keep Supabase Auth audit logs too.                                                                                                                                                      |

Index foreign-key and policy lookup columns, especially active memberships by user and active office assignments by office/institution. Enforce role/tenant/district consistency in the database; a caller cannot choose a different district in an API body. Multiple direct accounts and office assignments reference the **same institution tenant**, never duplicated ownership records.

Future personnel, attendance, correction, taxonomy and Drive metadata tables must be added in their respective phases after source reconciliation. Plan `(person_id, institution_id)` composite references and a unique person/institution/date/session attendance key. Changes, corrections, soft deletion and restoration must be atomic with an immutable audit event and mandatory reason; no client-side audit timestamp. Do not create fake attendance to populate a dashboard.

## RPC: `public.nwdcms_access_context()`

No arguments. Callable only by `authenticated`, not `anon` or PUBLIC. It must derive the user from `auth.uid()`, not a request parameter, `user_metadata`, role label, email domain or gender. Return **one JSON object**, or null for disabled/unassigned accounts:

```json
{
  "schema_version": 1,
  "user_id": "<verified auth UUID>",
  "display_name": "<profile name>",
  "enabled": true,
  "memberships": [
    {
      "tenant_id": "<tenant UUID>",
      "tenant_name": "<tenant name>",
      "tenant_kind": "district | office | school | hospital",
      "district_id": "<district tenant UUID>",
      "role_code": "<database role code>",
      "permissions": ["institutions.read"]
    }
  ],
  "assignments": [
    {
      "office_id": "<office UUID>",
      "institution_id": "<institution tenant UUID>",
      "district_id": "<district tenant UUID>",
      "permissions": ["institutions.read"]
    }
  ]
}
```

The angle-bracket values above are schema notation, not seed data. The application validates this response strictly and verifies that `user_id` equals the user returned by Supabase Auth. No extra fields, tokens, emails of other users, or raw source records belong in the response. Only active profiles, memberships, roles, tenant hierarchy and explicit assignments are included. If an institution/office/district is deactivated, its memberships and assignments must cease to grant access immediately, even when a JWT remains unexpired. Do not cache permissions in a client-writable claim.

If a narrow SECURITY DEFINER helper is necessary to avoid recursive membership RLS, pin `search_path`, schema-qualify every object, validate `auth.uid()`, limit grants and return only the caller's authorized context. It must not accept arbitrary user IDs or expose generic SQL. Prefer stable, tested policy helpers. A successful RPC response does not substitute for independently protecting every underlying table with RLS.

## RLS and server authorization contract

Enable RLS on every exposed table and revoke anonymous access. User-writable metadata never confers a role. Membership, role, profile activation and assignment tables have no direct authenticated INSERT/UPDATE/DELETE grants; administrative changes will go through narrowly authorized, audited server/database operations in Phase 2.

For every protected institution row and every related record, require an enabled profile plus an active district, institution, role and membership. Grant a capability only if:

1. The caller has that capability on the institution's district tenant, **or**
2. the caller has that capability on that exact school/hospital tenant, **or**
3. the caller has that capability on an office tenant **and** that office has an active, same-district assignment to this institution with the same capability.

No permission is inferred from Male/Female, health category or sub-division. Those fields may help an administrator review assignments, but do not grant visibility. An assignment alone does not override a view-only office membership. An office's permission to view staff does not imply permission to edit attendance, manage accounts or reassign an institution.

Use both USING and WITH CHECK where appropriate. Apply policies to exports, child records, views, RPCs and future storage metadata. Prevent tenant/district reassignment through ordinary record edits. Security-invoker views must preserve RLS; revoke access to any definer view that bypasses it. The app uses the caller's session and a publishable/anon key only; no service-role client may be used to bypass missing policies.

## Initial DC account and project settings

Inspect the target project first and record its ID/schema version without exporting secrets. Through Lovable/Supabase administration, create or invite the real nominated DC user; create the matching enabled profile, district tenant, role capabilities and active membership in a controlled operation. Record that administrative action. The account owner receives any invitation/password setup flow directly; do not commit or return a password in project files. This is the only initial bootstrap; it must not create roles or office assignments from the preview's simulated officer names.

Disable public self-signup and anonymous sign-in. Configure password policy and Supabase Auth rate limits; protect the sign-in endpoint with Vercel Firewall/rate controls appropriate to the deployment. Use the actual HTTPS application origin. Test local session sign-out, refresh, disabled accounts and membership revocation. A password-reset and account-admin workflow belongs to Phase 2; Phase 1 directs users to their administrator.

Set `APP_ORIGIN`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Lovable Secrets / Vercel server environment. This app intentionally rejects service-role and `sb_secret` keys as its application key. Do not add secrets to `VITE_*`, the repo, browser storage or response JSON.

## Required real-database verification before Phase 1 completion

Use disposable test identities/fixtures in an isolated project or branch, with no changes to historical production records. Exercise both the application and direct Data API calls using the publishable key and each user's actual JWT:

- Anonymous user: no context, no protected rows, no mutations.
- DC for district A: authorized district A records; no district B records or membership escalation.
- Female office: only explicitly assigned institutions. A matching-gender unassigned institution must be denied. An explicitly assigned exception is governed by its actual assignment, not a frontend gender rule.
- Male office: same explicit-assignment rules; no access to another office's institutions by URL/ID changes.
- View-only office: no writes even if an assignment includes write capabilities.
- School A / hospital A: own rows only; no personnel/attendance rows of B; altered district, tenant, person, request payload and API filters cannot bypass RLS.
- Disabled user, tenant, district or revoked membership/assignment: deny on next authorization query without waiting for JWT expiry.
- Own profile, role/permissions, assignments and audit log: cannot be escalated, rewritten or deleted by ordinary users.
- RPC no arguments: caller cannot impersonate a different UID; SECURITY DEFINER and view grants do not expose cross-tenant data.
- Sign-in refresh, rejected login, logout, expired token and upstream failure: secure cookies, no token/body leakage and no shared cached responses.

Save test output, applied migration IDs, policy definitions and an advisor report as release evidence. Until this passes, Phase 1 is an application foundation with a pending database dependency, not a production-ready multi-tenant system. Do not begin Phases 2–6 or switch the existing deployment.

References checked during implementation: [Supabase SSR client setup](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [server client API](https://supabase.github.io/ssr/functions/createServerClient.html), and [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security).
