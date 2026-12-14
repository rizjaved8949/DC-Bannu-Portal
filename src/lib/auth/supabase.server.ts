import { createServerClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import type { AuthConfig } from "./config.server";

/** New caller-scoped client for EVERY request; never share auth state or an admin client. */
export function createRequestSupabase(request: Request, config: AuthConfig) {
  const headers = new Headers();
  const cookies = new Map(
    parseCookieHeader(request.headers.get("cookie") ?? "").map(({ name, value }) => [name, value]),
  );
  const client = createServerClient(config.supabaseUrl, config.publishableKey, {
    cookieOptions: {
      name: "nwd-session",
      path: "/",
      httpOnly: true,
      secure: config.secureCookies,
      sameSite: "lax",
      maxAge: 60 * 60 * 8,
    },
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (updates, cacheHeaders) => {
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
        for (const { name, value, options } of updates) {
          cookies.set(name, value);
          headers.append(
            "set-cookie",
            serializeCookieHeader(name, value, {
              ...options,
              path: "/",
              httpOnly: true,
              secure: config.secureCookies,
              sameSite: "lax",
            }),
          );
        }
      },
    },
  });
  // Forward refreshed tokens within this request. A second SSR client must not
  // reuse the original expired cookie and refresh the same token again.
  function forwardRequest() {
    const forwarded = new Headers(request.headers);
    forwarded.set(
      "cookie",
      [...cookies]
        .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
        .join("; "),
    );
    return new Request(request, { headers: forwarded });
  }
  return { client, headers, forwardRequest };
}
export type RequestSupabase = ReturnType<typeof createRequestSupabase>;
