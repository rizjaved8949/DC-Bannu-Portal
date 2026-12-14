import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/** Local operator helper; cookies and credentials never leave the configured app origin. */
export async function districtApi() {
  const root = resolve(import.meta.dirname, "..");
  const origin = new URL(process.env["APP_ORIGIN"] ?? "");
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    !(
      origin.protocol === "https:" ||
      (origin.protocol === "http:" && ["127.0.0.1", "localhost"].includes(origin.hostname))
    )
  )
    throw new Error("Set a secure canonical APP_ORIGIN.");
  const credentials = JSON.parse(
    await readFile(resolve(root, "private/credentials/deputy-commissioner.json"), "utf8"),
  ) as { username: string; password: string; district_id: string };
  const cookies = new Map<string, string>();
  async function api(path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(origin.origin + path, {
      method: body === undefined ? "GET" : "POST",
      redirect: "manual",
      headers: {
        origin: origin.origin,
        cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0]!;
      const split = pair.indexOf("=");
      if (split > 0) cookies.set(pair.slice(0, split), pair.slice(split + 1));
    }
    const result = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(
        result && typeof result.message === "string"
          ? result.message
          : `Account request failed (${response.status}).`,
      );
    return result;
  }
  await api("/api/auth/login", { username: credentials.username, password: credentials.password });
  return { api, districtId: credentials.district_id, close: () => api("/api/auth/logout", {}) };
}
