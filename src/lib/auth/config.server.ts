import { AuthFailure } from "./contracts";

export interface AuthConfig {
  origin: string;
  supabaseUrl: string;
  publishableKey: string;
  secureCookies: boolean;
  localReview?: boolean;
}

/** Server-only configuration. The caller data client uses a publishable key; Auth Admin is configured separately. */
export function readAuthConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  try {
    const origin = new URL(env["APP_ORIGIN"] ?? "");
    const supabase = new URL(env["SUPABASE_URL"] ?? "");
    const isLocal = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const safeUrl = (url: URL) =>
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/" &&
      (url.protocol === "https:" ||
        (env["NODE_ENV"] !== "production" && url.protocol === "http:" && isLocal(url)));
    const key = env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
    let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
    if (!publicKey && key.split(".").length === 3) {
      // Legacy anon keys are allowed; service_role JWTs and sb_secret keys are rejected.
      const payload = JSON.parse(Buffer.from(key.split(".")[1]!, "base64url").toString("utf8"));
      publicKey = payload.role === "anon";
    }
    if (!safeUrl(origin) || !safeUrl(supabase) || !publicKey) throw new Error("Invalid config");
    const localReview = env["NWD_LOCAL_REVIEW"] === "1";
    if (localReview && (env["NODE_ENV"] === "production" || !isLocal(origin)))
      throw new Error("Review mode requires a local development origin");
    return {
      origin: origin.origin,
      supabaseUrl: supabase.origin,
      publishableKey: key,
      secureCookies: origin.protocol === "https:",
      ...(localReview ? { localReview: true } : {}),
    };
  } catch {
    throw new AuthFailure("not_configured", 503);
  }
}
