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
      name: config.localReview ? "nwd-review-session" : "nwd-session",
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
  if (config.localReview) {
    const rpc = client.rpc.bind(client);
    client.rpc = ((name, args, options) =>
      rpc(name.replace(/^nwdcms_/, "nwdcms_review_"), args, options)) as typeof client.rpc;
  }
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
    // Nitro may supply a proxied Request; passing it as the Request constructor
    // input triggers Node 24's native private-field brand check. Only read page
    // requests are forwarded here; construct them from their public URL/method.
    if (request.method !== "GET" && request.method !== "HEAD")
      throw new Error("Only read requests may be forwarded to workspace rendering");
    return new Request(request.url, { method: request.method, headers: forwarded });
  }
  return { client, headers, forwardRequest };
}
export type RequestSupabase = ReturnType<typeof createRequestSupabase>;
