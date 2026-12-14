import {
  accessContextSchema,
  AuthFailure,
  type AccessContext,
  type LivePageState,
} from "./contracts";
import { readAuthConfig } from "./config.server";
import { createRequestSupabase, type RequestSupabase } from "./supabase.server";

/** getUser validates with Supabase Auth; getSession/user_metadata are never authorization. */
export async function requirePrincipal(scope: RequestSupabase): Promise<AccessContext> {
  const { data, error } = await scope.client.auth.getUser();
  if (error || !data.user) {
    if (error && (error.status == null || error.status >= 500))
      throw new AuthFailure("unavailable", 503);
    throw new AuthFailure("session_expired", 401);
  }
  const result = await scope.client.rpc("nwdcms_access_context");
  if (result.error) throw new AuthFailure("unavailable", 503);
  const parsed = accessContextSchema.safeParse(result.data);
  if (!parsed.success || parsed.data.user_id !== data.user.id)
    throw new AuthFailure("no_access", 403);
  return parsed.data;
}

export async function loadLivePage(
  request: Request,
): Promise<{ state: LivePageState; headers: Headers }> {
  let config;
  try {
    config = readAuthConfig();
  } catch {
    return {
      state: { configured: false, principal: null, error: "not_configured" },
      headers: new Headers(),
    };
  }
  const scope = createRequestSupabase(request, config);
  try {
    const principal = await requirePrincipal(scope);
    return { state: { configured: true, principal, error: null }, headers: scope.headers };
  } catch (error) {
    return {
      state: {
        configured: true,
        principal: null,
        error: error instanceof AuthFailure ? error.code : "unavailable",
      },
      headers: scope.headers,
    };
  }
}
