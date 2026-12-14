import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** The public prototype must never collect credentials or sign users in as a chosen role. */
export const getSecureLoginDestination = createServerFn({ method: "GET" }).handler(async () => {
  const { readAuthConfig } = await import("./config.server");
  try {
    const destination = readAuthConfig().origin;
    if (destination !== new URL(getRequest().url).origin) return `${destination}/login`;
  } catch {
    // The separate local live server owns authentication; the prototype has no auth APIs.
    if (import.meta.env.DEV) return "http://127.0.0.1:8081/login";
  }
  return null;
});
