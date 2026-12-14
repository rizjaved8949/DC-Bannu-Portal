import { AuthFailure, loginSchema } from "./contracts";
import { readAuthConfig, type AuthConfig } from "./config.server";
import { createRequestSupabase, type RequestSupabase } from "./supabase.server";
import { requirePrincipal } from "./session.server";

export function privateResponse(response: Response, authHeaders = new Headers()): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store, max-age=0");
  headers.set("pragma", "no-cache");
  headers.set("expires", "0");
  headers.set("vary", "Cookie");
  headers.set("referrer-policy", "same-origin");
  headers.set("x-content-type-options", "nosniff");
  for (const cookie of authHeaders.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(response.body, { status: response.status, headers });
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}
function redirect(path: string) {
  return new Response(null, { status: 303, headers: { location: path } });
}

function assertSameOrigin(request: Request, config: AuthConfig) {
  if (
    request.headers.get("origin") !== config.origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new AuthFailure("invalid_request", 403);
}

/** Bounded streaming read also handles chunked requests without Content-Length. */
async function readLogin(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim();
  if (type !== "application/json" && type !== "application/x-www-form-urlencoded") {
    throw new AuthFailure("invalid_request", 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AuthFailure("invalid_request", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) {
      await reader.cancel();
      throw new AuthFailure("invalid_request", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const body = new TextDecoder().decode(bytes);
  try {
    let input: unknown;
    if (type === "application/json") input = JSON.parse(body);
    else {
      const fields = [...new URLSearchParams(body)];
      if (new Set(fields.map(([key]) => key)).size !== fields.length)
        throw new Error("Duplicate fields");
      input = Object.fromEntries(fields);
    }
    return loginSchema.parse(input);
  } catch {
    throw new AuthFailure("invalid_request", 400);
  }
}

interface AuthHttpDependencies {
  config?: () => AuthConfig;
  client?: (request: Request, config: AuthConfig) => RequestSupabase;
}

/** Injectable boundary supports meaningful endpoint tests without a fabricated production backend. */
export async function handleAuthRequest(
  request: Request,
  dependencies: AuthHttpDependencies = {},
): Promise<Response> {
  const path = new URL(request.url).pathname;
  const form = request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  let scope: RequestSupabase | undefined;
  try {
    if (!["/api/auth/login", "/api/auth/logout", "/api/auth/session"].includes(path))
      return privateResponse(json({ error: "not_found" }, 404));
    const expectedMethod = path === "/api/auth/session" ? "GET" : "POST";
    if (request.method !== expectedMethod)
      return privateResponse(
        new Response(null, { status: 405, headers: { allow: expectedMethod } }),
      );
    const config = (dependencies.config ?? readAuthConfig)();
    if (request.method === "POST") assertSameOrigin(request, config);
    // Parse before creating a client so malformed credentials never reach Supabase.
    const credentials = path === "/api/auth/login" ? await readLogin(request) : undefined;
    scope = (dependencies.client ?? createRequestSupabase)(request, config);
    if (credentials) {
      const { error } = await scope.client.auth.signInWithPassword(credentials);
      if (error) {
        if (error.status === 429) throw new AuthFailure("rate_limited", 429);
        if (error.status == null || error.status >= 500) throw new AuthFailure("unavailable", 503);
        throw new AuthFailure("invalid_credentials", 401);
      }
      try {
        await requirePrincipal(scope);
      } catch (error) {
        // Do not issue a usable application session without an active database membership.
        await scope.client.auth.signOut({ scope: "local" });
        throw error;
      }
      return privateResponse(form ? redirect("/") : json({ redirect: "/" }), scope.headers);
    }
    if (path === "/api/auth/logout") {
      const { error } = await scope.client.auth.signOut({ scope: "local" });
      if (error) throw new AuthFailure("unavailable", 503);
      return privateResponse(
        form ? redirect("/login") : json({ redirect: "/login" }),
        scope.headers,
      );
    }
    return privateResponse(json({ principal: await requirePrincipal(scope) }), scope.headers);
  } catch (error) {
    const failure = error instanceof AuthFailure ? error : new AuthFailure("unavailable", 503);
    const response = form
      ? redirect(`/login?error=${failure.code}`)
      : json({ error: failure.code, message: failure.message }, failure.status);
    if (failure.code === "rate_limited") response.headers.set("retry-after", "60");
    return privateResponse(response, scope?.headers);
  }
}

/** Live requests cannot enter the public preview or its role-switching workflows. */
export async function serveLiveRequest(
  request: Request,
  next: (request: Request) => Promise<Response>,
): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/auth/")) return handleAuthRequest(request);
  // The live router contains only the public sign-in page, authorized home, and its safe loader.
  if (
    path === "/login" ||
    path.startsWith("/_serverFn/") ||
    path.startsWith("/_build/") ||
    path.startsWith("/assets/")
  ) {
    return privateResponse(await next(request));
  }
  if (path !== "/") return privateResponse(json({ error: "not_found" }, 404));
  if (request.method !== "GET" && request.method !== "HEAD")
    return privateResponse(new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }));
  let scope: RequestSupabase | undefined;
  try {
    scope = createRequestSupabase(request, readAuthConfig());
    await requirePrincipal(scope);
    return privateResponse(await next(scope.forwardRequest()), scope.headers);
  } catch (error) {
    const code = error instanceof AuthFailure ? error.code : "unavailable";
    return privateResponse(redirect(`/login?error=${code}`), scope?.headers);
  }
}
