import { useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { Building2, ChevronRight, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { AUTH_MESSAGES, type AccessContext, type AuthErrorCode } from "@/lib/auth/contracts";
import { useLiveAuth } from "./auth-context";
import { LoginTypeTabs, type LoginType } from "@/components/auth/login-type-tabs";
import { viewSchema } from "@/lib/workspace/contracts";
const OperationalWorkspace = lazy(() =>
  import("./workspace-dashboard").then((module) => ({ default: module.OperationalWorkspace })),
);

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

import { PageHeader } from "./page-header";
export { PageHeader };

export function SecureLogin() {
  const auth = useLiveAuth();
  const [loginType, setLoginType] = useState<LoginType>("dc");
  const [signingIn, setSigningIn] = useState(false);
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
            district management.
          </h2>
          <p>
            Manage district information, schools, health facilities and staff. Open the attendance
            portal for daily staff and student attendance within your assigned institutions.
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
            description="Choose your account type, then enter your username and password."
          />
          <LoginTypeTabs value={loginType} onChange={setLoginType} />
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
            <form
              action="/api/auth/login"
              method="post"
              className="auth-form"
              onSubmit={() => setSigningIn(true)}
            >
              <label htmlFor="auth-username">
                Username
                <input
                  id="auth-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={64}
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={!auth.configured}
                  placeholder="Your assigned username"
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
              <button
                className="auth-primary"
                type="submit"
                disabled={!auth.configured || signingIn}
              >
                <LockKeyhole className="size-4" />
                {signingIn ? "Signing in…" : "Sign in to my workspace"}
              </button>
            </form>
          )}
          <p className="auth-help">
            Need an account or password reset? Contact your district administrator.
          </p>
          <p className="auth-security-note">
            <ShieldCheck className="size-4" aria-hidden />
            Your account opens only the workspaces assigned to you.
          </p>
        </div>
      </main>
    </div>
  );
}

export function SecureWorkspace() {
  const auth = useLiveAuth();
  const search = useRouterState({
    select: (state) =>
      state.location.search as {
        view?: string;
        q?: string;
        institution?: string;
        day?: string;
        recordTab?: string;
      },
  });
  const defaultView = auth.principal?.memberships.some(
    (m) => m.tenant_kind === "district" || m.tenant_kind === "office",
  )
    ? "overview"
    : "attendance-dashboard";
  const view = viewSchema.safeParse(search.view ?? defaultView);
  if (!auth.principal)
    return (
      <main className="auth-page">
        <PageHeader title="Please sign in" description="Sign in to open your assigned workspace." />
        <a className="auth-primary" href="/login">
          Sign in
        </a>
      </main>
    );
  return (
    <Suspense
      fallback={
        <main className="auth-page">
          <div className="account-loading" role="status">
            Loading your dashboard…
          </div>
        </main>
      }
    >
      <OperationalWorkspace
        principal={auth.principal}
        view={view.success ? view.data : defaultView}
        initialSearch={(search.q ?? "").slice(0, 100)}
        institution={
          typeof search.institution === "string" ? search.institution.slice(0, 36) : undefined
        }
        day={typeof search.day === "string" ? search.day.slice(0, 10) : undefined}
        recordTab={typeof search.recordTab === "string" ? search.recordTab.slice(0, 30) : undefined}
      />
    </Suspense>
  );
}
