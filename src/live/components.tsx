import { useRouterState } from "@tanstack/react-router";
import { Building2, ChevronRight, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { AUTH_MESSAGES, type AccessContext, type AuthErrorCode } from "@/lib/auth/contracts";
import { useLiveAuth } from "./auth-context";
function Brand() {
  return (
    <a className="auth-brand" href="/" aria-label="NWD Connect workspace">
      <span aria-hidden>
        <Building2 />
      </span>
      <strong>
        NWD <span>Connect</span>
        <small>District Administration · North Waziristan</small>
      </strong>
    </a>
  );
}

/** Same English title/description convention as the preview, without its mock clock dependency. */
export function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="auth-page-header">
      <p className="page-eyebrow">District attendance management</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  );
}

export function SecureLogin() {
  const auth = useLiveAuth();
  const error = useRouterState({
    select: (state) => state.location.search as { error?: string },
  }).error;
  const code = error && Object.hasOwn(AUTH_MESSAGES, error) ? (error as AuthErrorCode) : null;
  const message = !auth.configured
    ? AUTH_MESSAGES.not_configured
    : code
      ? AUTH_MESSAGES[code]
      : null;
  return (
    <div className="auth-login">
      <aside className="auth-story">
        <Brand />
        <div>
          <ShieldCheck className="size-9" aria-hidden />
          <h2>
            One place for your
            <br />
            daily attendance.
          </h2>
          <p>
            Sign in to the institutions and offices assigned to you. Your district administrator
            manages account access.
          </p>
        </div>
        <p>Schools · Hospitals · Administrative offices</p>
      </aside>
      <main className="auth-entry" id="main-content">
        <div className="auth-login-card">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <PageHeader
            title="Sign in"
            description="Use the account provided by your district administrator."
          />
          {message && (
            <div className="auth-notice" role="alert">
              {message}
            </div>
          )}
          {auth.principal && !code ? (
            <div className="space-y-4">
              <p>
                You are signed in as <strong>{auth.principal.display_name}</strong>.
              </p>
              <a className="auth-primary" href="/">
                Open my workspace <ChevronRight className="size-4" />
              </a>
            </div>
          ) : (
            <form action="/api/auth/login" method="post" className="auth-form">
              <label htmlFor="auth-email">
                Email address
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  maxLength={254}
                  disabled={!auth.configured}
                  placeholder="name@example.com"
                />
              </label>
              <label htmlFor="auth-password">
                Password
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={4096}
                  disabled={!auth.configured}
                />
              </label>
              <button className="auth-primary" type="submit" disabled={!auth.configured}>
                <LockKeyhole className="size-4" />
                Sign in to my workspace
              </button>
            </form>
          )}
          <p className="auth-help">
            Need an account or password reset? Contact your district administrator.
          </p>
          <p className="auth-security-note">
            <ShieldCheck className="size-4" aria-hidden />
            Access is assigned to your account.
          </p>
        </div>
      </main>
    </div>
  );
}

export function SecureWorkspace() {
  const auth = useLiveAuth();
  const principal = auth.principal;
  if (!principal)
    return (
      <main className="auth-page">
        <PageHeader
          title="Please sign in"
          description="Your session could not be verified. Sign in to open your assigned workspace."
        />
        <a className="auth-primary" href="/login">
          Sign in
        </a>
      </main>
    );
  return (
    <div className="auth-workspace">
      <header className="auth-topbar">
        <Brand />
        <form action="/api/auth/logout" method="post">
          <button className="auth-secondary" type="submit">
            <LogOut className="size-4" />
            Sign out
          </button>
        </form>
      </header>
      <main className="auth-page" id="main-content">
        <PageHeader
          title={`Welcome, ${principal.display_name}`}
          description="These are the active workspaces assigned to your account by the district administrator."
        />
        <section className="panel auth-assignment-section" aria-labelledby="assigned-heading">
          <div className="panel-heading">
            <h2 id="assigned-heading">Your workspaces</h2>
            <span className="num">
              {principal.memberships.length} active{" "}
              {principal.memberships.length === 1 ? "assignment" : "assignments"}
            </span>
          </div>
          <div className="auth-assignment-list">
            {principal.memberships.map((membership, index) => (
              <WorkspaceCard
                key={`${membership.tenant_id}-${membership.role_code}-${index}`}
                principal={principal}
                membership={membership}
              />
            ))}
          </div>
        </section>
        <div className="auth-notice auth-information">
          <ShieldCheck className="size-5 shrink-0" aria-hidden />
          <div>
            <strong>Your account is ready</strong>
            <p>
              Institution management and attendance will appear here when enabled. Existing register
              records are preserved separately; no attendance has been added by signing in.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
function WorkspaceCard({
  principal,
  membership,
}: {
  principal: AccessContext;
  membership: AccessContext["memberships"][number];
}) {
  const assigned = new Set(
    principal.assignments
      .filter((assignment) => assignment.office_id === membership.tenant_id)
      .map((assignment) => assignment.institution_id),
  ).size;
  const kindLabel = {
    district: "District administration",
    office: "Administrative office",
    school: "School",
    hospital: "Hospital",
  }[membership.tenant_kind];
  const readOnly = !membership.permissions.some((permission) =>
    [
      "institutions.manage",
      "personnel.manage",
      "attendance.record",
      "attendance.correct",
      "accounts.manage",
      "assignments.manage",
      "attendance.approve",
      "attendance.delete",
      "attendance.restore",
    ].includes(permission),
  );
  return (
    <article className="auth-assignment">
      <span className="auth-assignment-icon" aria-hidden>
        <Building2 />
      </span>
      <div>
        <p className="auth-kind">{kindLabel}</p>
        <h3>{membership.tenant_name}</h3>
        <p>
          {readOnly ? "View access" : "Management permissions assigned"}
          {membership.tenant_kind === "office" &&
            ` · ${assigned} explicitly assigned ${assigned === 1 ? "institution" : "institutions"}`}
        </p>
      </div>
      <ShieldCheck
        className="size-5 text-kurram shrink-0"
        aria-label="Verified account assignment"
      />
    </article>
  );
}
