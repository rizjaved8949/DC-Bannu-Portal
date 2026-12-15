import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { getLivePageState } from "../page-state";
import { PageHeader } from "../components";
import { LiveAuthContext } from "../auth-context";
import { livePageStateSchema } from "@/lib/auth/contracts";
import appCss from "../../styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: () => getLivePageState(),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "NWD Connect · District Management System" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  ),
  component: LiveRoot,
  notFoundComponent: () => (
    <main className="auth-page">
      <PageHeader title="Page not found" description="Use your workspace to continue." />
      <a href="/">Open workspace</a>
    </main>
  ),
  errorComponent: () => (
    <main className="auth-page">
      <PageHeader
        title="The workspace could not load"
        description="Please refresh the page and try again."
      />
      <a className="auth-primary" href="/login">
        Return to sign-in
      </a>
    </main>
  ),
});
function LiveRoot() {
  const { queryClient } = Route.useRouteContext();
  // Validate the serialized loader projection before mounting the authenticated UI.
  const auth = livePageStateSchema.parse(Route.useLoaderData());
  return (
    <QueryClientProvider client={queryClient}>
      <LiveAuthContext.Provider value={auth}>
        <Outlet />
      </LiveAuthContext.Provider>
    </QueryClientProvider>
  );
}
