// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleAuthRequest, serveLiveRequest } from "@/lib/auth/http.server";
import { usernameAuthIdentifier } from "@/lib/auth/username";
import { requirePrincipal } from "@/lib/auth/session.server";
import type { RequestSupabase } from "@/lib/auth/supabase.server";
import { createRequestSupabase } from "@/lib/auth/supabase.server";
import type { AccessContext } from "@/lib/auth/contracts";

const userId = "40000000-0000-4000-8000-000000000001";
const tenantId = "10000000-0000-4000-8000-000000000001";
const context: AccessContext = {
  schema_version: 1,
  user_id: userId,
  display_name: "Test administrator",
  enabled: true,
  memberships: [
    {
      tenant_id: tenantId,
      tenant_name: "Test district",
      tenant_kind: "district",
      district_id: tenantId,
      role_code: "dc",
      permissions: ["institutions.read"],
    },
  ],
  assignments: [],
};
const config = () => ({
  origin: "https://attendance.example",
  supabaseUrl: "https://project.supabase.co",
  publishableKey: "sb_publishable_test",
  secureCookies: true,
});
const credentials = { username: "test-operator", password: "a-long-test-password" };

function fixture() {
  const signInWithPassword = vi.fn().mockResolvedValue({ data: { session: {} }, error: null });
  const getUser = vi.fn().mockResolvedValue({
    data: { user: { id: userId, user_metadata: { role: "dc" } } },
    error: null,
  });
  const signOut = vi.fn().mockResolvedValue({ error: null });
  const rpc = vi.fn().mockResolvedValue({ data: structuredClone(context), error: null });
  const scope = {
    client: { auth: { signInWithPassword, getUser, signOut }, rpc },
    headers: new Headers(),
  } as unknown as RequestSupabase;
  return {
    scope,
    signInWithPassword,
    getUser,
    signOut,
    rpc,
    dependencies: { config, client: () => scope },
  };
}
function login(body: unknown = credentials, headers: Record<string, string> = {}) {
  return new Request("https://attendance.example/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://attendance.example",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("authentication HTTP boundary", () => {
  it("accepts verified credentials only after a matching database context and exposes no tokens", async () => {
    const f = fixture();
    f.scope.headers.append(
      "set-cookie",
      "nwd-session=server-managed; Path=/; HttpOnly; Secure; SameSite=Lax",
    );
    const response = await handleAuthRequest(login(), f.dependencies);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ redirect: "/" });
    expect(f.rpc).toHaveBeenCalledWith("nwdcms_access_context");
    expect(f.signInWithPassword).toHaveBeenCalledWith({
      email: usernameAuthIdentifier(credentials.username),
      password: credentials.password,
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.getSetCookie()[0]).toContain("HttpOnly");
  });
  it("ignores user_metadata roles when the account has no database assignment", async () => {
    const f = fixture();
    f.rpc.mockResolvedValue({ data: null, error: null });
    const response = await handleAuthRequest(login(), f.dependencies);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "no_access" });
    expect(f.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("denies mismatched users, disabled accounts and unavailable schema", async () => {
    for (const invalid of [
      { ...context, user_id: tenantId },
      { ...context, enabled: false },
    ]) {
      const f = fixture();
      f.rpc.mockResolvedValue({ data: invalid, error: null });
      await expect(requirePrincipal(f.scope)).rejects.toMatchObject({ status: 403 });
    }
    const f = fixture();
    f.rpc.mockResolvedValue({ data: null, error: { message: "sensitive database detail" } });
    const response = await handleAuthRequest(login(), f.dependencies);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("sensitive database detail");
  });
  it.each([
    { role: "dc" },
    { tenant_id: tenantId },
    { username: "invalid name" },
    { email: "invalid" },
    { password: "" },
  ])("rejects invalid/privilege-bearing payload %j", async (extra) => {
    const f = fixture();
    const response = await handleAuthRequest(login({ ...credentials, ...extra }), f.dependencies);
    expect(response.status).toBe(400);
    expect(f.signInWithPassword).not.toHaveBeenCalled();
  });
  it.each(["https://attacker.example", "null", ""])(
    "blocks mutations with origin %s",
    async (origin) => {
      const f = fixture();
      const response = await handleAuthRequest(login(credentials, { origin }), f.dependencies);
      expect(response.status).toBe(403);
      expect(f.signInWithPassword).not.toHaveBeenCalled();
    },
  );
  it("blocks oversized streamed bodies and duplicate form fields", async () => {
    const f = fixture();
    expect(
      (
        await handleAuthRequest(
          login({ ...credentials, password: "x".repeat(10000) }),
          f.dependencies,
        )
      ).status,
    ).toBe(413);
    const response = await handleAuthRequest(
      new Request("https://attendance.example/api/auth/login", {
        method: "POST",
        headers: {
          origin: "https://attendance.example",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "username=one&username=two&password=test",
      }),
      f.dependencies,
    );
    expect(response.headers.get("location")).toBe("/login?error=invalid_request");
    expect(f.signInWithPassword).not.toHaveBeenCalled();
  });
  it("uses generic login errors and passes through rate limiting", async () => {
    const f = fixture();
    f.signInWithPassword.mockResolvedValue({
      error: { status: 400, message: "user does not exist" },
    });
    const denied = await handleAuthRequest(login(), f.dependencies);
    expect(denied.status).toBe(401);
    expect(await denied.text()).not.toContain("does not exist");
    f.signInWithPassword.mockResolvedValue({ error: { status: 429 } });
    const limited = await handleAuthRequest(login(), f.dependencies);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
  });
  it("keeps session reads private and rejects unverified cookie identities", async () => {
    const f = fixture();
    const request = new Request("https://attendance.example/api/auth/session");
    expect(
      (await (await handleAuthRequest(request, f.dependencies)).json()).principal.user_id,
    ).toBe(userId);
    f.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401 } });
    const denied = await handleAuthRequest(request, f.dependencies);
    expect(denied.status).toBe(401);
    expect(denied.headers.get("vary")).toBe("Cookie");
  });
  it("requires POST and same-origin logout, with a local Supabase sign-out", async () => {
    const f = fixture();
    const url = "https://attendance.example/api/auth/logout";
    expect((await handleAuthRequest(new Request(url), f.dependencies)).status).toBe(405);
    expect(
      (await handleAuthRequest(new Request(url, { method: "POST" }), f.dependencies)).status,
    ).toBe(403);
    expect(
      (
        await handleAuthRequest(
          new Request(url, { method: "POST", headers: { origin: "https://attendance.example" } }),
          f.dependencies,
        )
      ).status,
    ).toBe(200);
    expect(f.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("fails closed before protected rendering and cannot reach preview routes", async () => {
    vi.stubEnv("APP_ORIGIN", "");
    const render = vi.fn().mockResolvedValue(new Response("private content"));
    const response = await serveLiveRequest(new Request("https://attendance.example/"), render);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login?error=not_configured");
    expect(render).not.toHaveBeenCalled();
    expect(
      (await serveLiveRequest(new Request("https://attendance.example/schools"), render)).status,
    ).toBe(404);
  });
});

describe("real Supabase SSR cookie adapter", () => {
  it("forwards a Nitro-proxied Request without Node's native private-field brand error", () => {
    const original = new Request("https://attendance.example/", {
      headers: { "x-test": "preserved" },
    });
    const nitroRequest = new Proxy(original, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const forwarded = createRequestSupabase(nitroRequest, config()).forwardRequest();
    expect(forwarded.url).toBe(original.url);
    expect(forwarded.method).toBe("GET");
    expect(forwarded.headers.get("x-test")).toBe("preserved");
  });
  it("forwards refreshed cookies to SSR without refreshing an expired token twice", async () => {
    vi.stubEnv("APP_ORIGIN", config().origin);
    vi.stubEnv("SUPABASE_URL", config().supabaseUrl);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", config().publishableKey);
    const jwt = (exp: number) =>
      `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: userId, exp })).toString("base64url")}.test`;
    const expired = {
      access_token: jwt(1),
      refresh_token: "old-refresh",
      expires_at: 1,
      token_type: "bearer",
      user: { id: userId },
    };
    let refreshes = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        let data: unknown;
        if (url.includes("/auth/v1/token")) {
          refreshes++;
          data = {
            access_token: jwt(4102444800),
            refresh_token: "new-refresh",
            expires_in: 3600,
            token_type: "bearer",
            user: { id: userId },
          };
        } else data = url.includes("/auth/v1/user") ? { id: userId } : context;
        return new Response(JSON.stringify(data), {
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const cookie = `nwd-session=base64-${Buffer.from(JSON.stringify(expired)).toString("base64url")}`;
    const response = await serveLiveRequest(
      new Request("https://attendance.example/", { headers: { cookie } }),
      async (forwarded) => {
        expect(forwarded.headers.get("cookie")).not.toBe(cookie);
        await requirePrincipal(createRequestSupabase(forwarded, config()));
        return new Response("Verified workspace");
      },
    );
    expect(response.status).toBe(200);
    expect(refreshes).toBe(1);
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).toBe("Verified workspace");
  });

  it("writes secure HttpOnly cookies and keeps credential/token material out of response bodies", async () => {
    const token = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: userId, exp: 4102444800 })).toString("base64url")}.test-signature`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const data = url.includes("/auth/v1/token")
          ? {
              access_token: token,
              refresh_token: "test-refresh-token",
              expires_in: 3600,
              token_type: "bearer",
              user: { id: userId, email: usernameAuthIdentifier(credentials.username) },
            }
          : url.includes("/auth/v1/user")
            ? { id: userId, email: usernameAuthIdentifier(credentials.username) }
            : context;
        return new Response(JSON.stringify(data), {
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const response = await handleAuthRequest(login(), { config });
    expect(response.status).toBe(200);
    const cookies = response.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Path=\//i);
    }
    const body = await response.text();
    expect(body).not.toContain(token);
    expect(body).not.toContain("test-refresh-token");
    expect(body).not.toContain(credentials.password);
  });

  it("does not accept a supplied Authorization header as a cookie session", async () => {
    const response = await handleAuthRequest(
      new Request("https://attendance.example/api/auth/session", {
        headers: { authorization: "Bearer untrusted-user-supplied-token" },
      }),
      { config },
    );
    expect(response.status).toBe(401);
  });
});
