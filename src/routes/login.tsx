import { createFileRoute, redirect } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import { PageHeader } from "@/components/dcms/page-header";
import { getSecureLoginDestination } from "@/lib/auth/login-destination";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in · NWD Connect" }] }),
  beforeLoad: async () => {
    const destination = await getSecureLoginDestination();
    if (destination) throw redirect({ href: destination });
  },
  component: SignInUnavailable,
});

function SignInUnavailable() {
  return (
    <main className="auth-page" id="main-content">
      <PageHeader
        title="Secure sign-in"
        description="Every user signs in with their own username and password."
      />
      <section className="panel px-6 py-7" aria-labelledby="signin-unavailable-title">
        <LockKeyhole className="mb-3 size-6 text-kurram" aria-hidden />
        <h2 id="signin-unavailable-title" className="text-lg font-bold">
          Sign-in is awaiting activation
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          The district administrator is preparing secure account access. Please contact your
          administrator for your account details.
        </p>
      </section>
    </main>
  );
}
