import { AuthFailure } from "./contracts";
import type { AuthConfig } from "./config.server";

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
export function assertSameOrigin(request: Request, config: AuthConfig) {
  if (
    request.headers.get("origin") !== config.origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    throw new AuthFailure("invalid_request", 403);
  }
}
export async function readJsonBody(request: Request, limit = 16384): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json")
    throw new AuthFailure("invalid_request", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new AuthFailure("invalid_request", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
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
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AuthFailure("invalid_request", 400);
  }
}
