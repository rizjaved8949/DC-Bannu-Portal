import { describe, expect, it } from "vitest";
import { accessContextSchema, type AccessContext } from "@/lib/auth/contracts";
import { canAccessInstitution } from "@/lib/auth/authorization";
import { readAuthConfig } from "@/lib/auth/config.server";

const district = "10000000-0000-4000-8000-000000000001";
const otherDistrict = "10000000-0000-4000-8000-000000000002";
const office = "20000000-0000-4000-8000-000000000001";
const school = "30000000-0000-4000-8000-000000000001";
const hospital = "30000000-0000-4000-8000-000000000002";

function principal(kind: "district" | "office" | "school" | "hospital", id: string): AccessContext {
  return {
    schema_version: 1,
    user_id: "40000000-0000-4000-8000-000000000001",
    enabled: true,
    display_name: "Test user",
    memberships: [
      {
        tenant_id: id,
        tenant_name: "Test tenant",
        tenant_kind: kind,
        district_id: district,
        role_code: "configured-role",
        permissions: ["institutions.read", "attendance.record"],
      },
    ],
    assignments: [],
  };
}

describe("explicit institution permissions", () => {
  it("limits DC authority to its granted district", () => {
    const dc = principal("district", district);
    expect(
      canAccessInstitution(dc, { id: school, district_id: district }, "institutions.read"),
    ).toBe(true);
    expect(
      canAccessInstitution(dc, { id: hospital, district_id: otherDistrict }, "institutions.read"),
    ).toBe(false);
    expect(canAccessInstitution(dc, { id: school, district_id: district }, "accounts.manage")).toBe(
      false,
    );
  });
  it.each(["school", "hospital"] as const)("limits a %s to its exact institution", (kind) => {
    const user = principal(kind, school);
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "attendance.record"),
    ).toBe(true);
    expect(
      canAccessInstitution(user, { id: hospital, district_id: district }, "attendance.record"),
    ).toBe(false);
  });
  it.each(["female-office", "male-office"])("requires explicit assignments for %s", (role) => {
    const user = principal("office", office);
    user.memberships[0]!.role_code = role;
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "institutions.read"),
    ).toBe(false);
    user.assignments.push({
      office_id: office,
      institution_id: school,
      district_id: district,
      permissions: ["institutions.read"],
    });
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "institutions.read"),
    ).toBe(true);
    expect(
      canAccessInstitution(user, { id: hospital, district_id: district }, "institutions.read"),
    ).toBe(false);
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "attendance.record"),
    ).toBe(false);
  });
  it("does not let an assignment elevate a view-only membership", () => {
    const user = principal("office", office);
    user.memberships[0]!.permissions = ["institutions.read"];
    user.assignments.push({
      office_id: office,
      institution_id: school,
      district_id: district,
      permissions: ["attendance.record"],
    });
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "attendance.record"),
    ).toBe(false);
  });
  it("rejects assignments from another office/district and revoked assignments", () => {
    const user = principal("office", office);
    user.assignments.push({
      office_id: hospital,
      institution_id: school,
      district_id: district,
      permissions: ["institutions.read"],
    });
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "institutions.read"),
    ).toBe(false);
    user.assignments[0]!.office_id = office;
    user.assignments[0]!.district_id = otherDistrict;
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "institutions.read"),
    ).toBe(false);
    user.assignments = [];
    expect(
      canAccessInstitution(user, { id: school, district_id: district }, "institutions.read"),
    ).toBe(false);
  });
  it("rejects disabled and malformed principal projections", () => {
    const user = principal("district", district);
    expect(accessContextSchema.safeParse({ ...user, enabled: false }).success).toBe(false);
    expect(accessContextSchema.safeParse({ ...user, memberships: [] }).success).toBe(false);
    expect(accessContextSchema.safeParse({ ...user, schema_version: 2 }).success).toBe(false);
    expect(
      accessContextSchema.safeParse({ ...user, access_token: "must-not-serialize" }).success,
    ).toBe(false);
  });
});

describe("server auth configuration", () => {
  const env = {
    APP_ORIGIN: "https://attendance.example",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    NODE_ENV: "production",
  };
  it("accepts only public keys and HTTPS production origins", () => {
    expect(readAuthConfig(env).secureCookies).toBe(true);
    expect(() => readAuthConfig({ ...env, SUPABASE_PUBLISHABLE_KEY: "sb_secret_wrong" })).toThrow();
    const token = `e30.${btoa(JSON.stringify({ role: "service_role" }))}.signature`;
    expect(() => readAuthConfig({ ...env, SUPABASE_PUBLISHABLE_KEY: token })).toThrow();
    expect(() => readAuthConfig({ ...env, APP_ORIGIN: "http://attendance.example" })).toThrow();
    expect(() =>
      readAuthConfig({ ...env, APP_ORIGIN: "https://attendance.example/path" }),
    ).toThrow();
    expect(() =>
      readAuthConfig({ ...env, SUPABASE_URL: "https://secret@project.supabase.co" }),
    ).toThrow();
  });
  it("allows HTTP only for local development and reports missing config without values", () => {
    expect(
      readAuthConfig({ ...env, APP_ORIGIN: "http://127.0.0.1:8081", NODE_ENV: "development" })
        .secureCookies,
    ).toBe(false);
    expect(() => readAuthConfig({ ...env, APP_ORIGIN: "http://127.0.0.1:8081" })).toThrow();
    expect(() => readAuthConfig({})).toThrow("Secure sign-in is awaiting setup");
  });
});
