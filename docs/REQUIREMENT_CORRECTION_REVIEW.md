# Management and institution operations review

This change is for local review before a Git push or production migration.

## Existing architecture

The live TanStack application uses verified Supabase Auth, server-side HTTP boundaries,
PostgreSQL RPCs, explicit office assignments and RLS. The original school, health and HR
registers and named attendance records remain the source of existing information.

## Updated responsibilities

| Role | Management | Institution operations |
| --- | --- | --- |
| DC / Admin | Create officers/offices, schools and hospitals; initial designation selection; read district records and reports | Read only; no employee, attendance or daily report changes |
| Officer | Assigned institutions, their designation/category settings and reports/messages | No staff registration or attendance entry/editing |
| School | Own employee profiles, students, attendance and explanations to management | Own institution only |
| Hospital | Own staff profiles, attendance and explanations to management | Own institution only |

New employee registrations require complete personal and address details and a permitted
designation. Existing incomplete source records remain visible and are completed explicitly;
missing government fields are never invented. Identification accepts a valid CNIC or B-Form.
Photo metadata is reserved for later; this phase has no file, camera or media upload.

## Local review isolation

The local review uses an isolated `nwdcms_review_private` database namespace in the matching
configured Supabase project, with copied source records and explicit memberships. Its RPCs
have the `nwdcms_review_` prefix. Supabase still verifies actual user identities. Production
tables, role permissions and original account passwords are unchanged during this review.
Existing production identities cannot have their passwords reset from local review. New
review-only account creation is marked in Auth and grants access only to review memberships.

The same additive requirement migration is exercised on isolated PostgreSQL and the review
namespace. Its production application and the Git push wait for the owner's local review.
