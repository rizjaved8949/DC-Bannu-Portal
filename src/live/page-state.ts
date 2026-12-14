import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";

/** Only this safe projection is serialized. Supabase sessions/tokens stay in HttpOnly cookies. */
export const getLivePageState = createServerFn({ method: "GET" }).handler(async () => {
  const { loadLivePage } = await import("@/lib/auth/session.server");
  const { state, headers } = await loadLivePage(getRequest());
  setResponseHeader("cache-control", "private, no-store, max-age=0");
  const cookies = headers.getSetCookie();
  if (cookies.length) setResponseHeader("set-cookie", cookies);
  return state;
});
