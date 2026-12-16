// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { handleWorkspaceRequest } from "@/lib/workspace/http.server";
import {
  formatIdentity,
  isRepeatedDigits,
  isValidIdentity,
  employeeSaveSchema,
  configureSchema,
} from "@/lib/workspace/organization";
import type { AccessContext, Permission } from "@/lib/auth/contracts";
import type { RequestSupabase } from "@/lib/auth/supabase.server";

const district = "10000000-0000-4000-8000-000000000001";
const office = "20000000-0000-4000-8000-000000000001";
const institution = "30000000-0000-4000-8000-000000000001";
const elsewhere = "30000000-0000-4000-8000-000000000099";
const user = "40000000-0000-4000-8000-000000000001";
const category = "50000000-0000-4000-8000-000000000001";
const designation = "50000000-0000-4000-8000-000000000002";
const person = "50000000-0000-4000-8000-000000000003";
const requestId = "60000000-0000-4000-8000-000000000001";

const institutionPermissions: Permission[] = [
  "institutions.read",
  "personnel.read",
  "personnel.manage",
  "attendance.read",
  "attendance.record",
];
const officePermissions: Permission[] = [
  "institutions.read",
  "personnel.read",
  "attendance.read",
  "attendance.approve",
  "designations.manage",
];

/** An institution account: it owns its own employees but configures nothing. */
const institutionPrincipal: AccessContext = {
  schema_version: 1,
  user_id: user,
  display_name: "School account",
  enabled: true,
  memberships: [
    {
      tenant_id: institution,
      tenant_name: "Source school",
      tenant_kind: "school",
      district_id: district,
      role_code: "institution_manage",
      permissions: institutionPermissions,
    },
  ],
  assignments: [],
};

/** An officer: configures designations, never records personnel. */
const officePrincipal: AccessContext = {
  schema_version: 1,
  user_id: user,
  display_name: "Assigned officer",
  enabled: true,
  memberships: [
    {
      tenant_id: office,
      tenant_name: "Office",
      tenant_kind: "office",
      district_id: district,
      role_code: "office_manage",
      permissions: officePermissions,
    },
  ],
  assignments: [
    {
      office_id: office,
      institution_id: institution,
      district_id: district,
      permissions: officePermissions,
    },
  ],
};

const employeeRow = {
  id: person,
  institution_id: institution,
  district_id: district,
  institution_name: "Source school",
  kind: "school",
  name: "Zainab Bibi",
  origin: "registered",
  inactive_from: null,
  father_name: "Gul Rahman",
  cnic: "12345-1234567-1",
  b_form: null,
  dob: "1994-04-12",
  gender: "Female",
  address: "Mir Ali bazaar, street 4",
  district: "North Waziristan",
  tehsil: "Mir Ali",
  designation_id: designation,
  designation: "Senior Subject Specialist",
  category: "Teaching staff",
  mobile: "0300-1234567",
  additional_contact: null,
  photo_reference: null,
  version: 1,
  complete: true,
  attendance_category: "teacher",
  employment_type: "Regular",
  bps: 16,
  personnel_number: null,
  appointment_date: "2018-09-01",
  posting_date: "2021-04-01",
  qualification: "MSc, B.Ed",
  specialization: "Mathematics",
  council: null,
  council_number: null,
  council_valid_until: null,
  duty_shift: null,
  service_complete: true,
  updated_at: "2026-12-16T06:00:00.000Z",
};
const listSummary = { total: 1, complete: 1, partial: 0, name_only: 0, groups: { teacher: 1 } };

const configurationRow = {
  institution_id: institution,
  district_id: district,
  institution_name: "Source school",
  kind: "school",
  can_manage: true,
  categories: [
    {
      id: category,
      institution_id: institution,
      district_id: district,
      name: "Teaching staff",
      attendance_category: "teaching",
      active: true,
    },
  ],
  designations: [
    {
      id: designation,
      institution_id: institution,
      district_id: district,
      category_id: category,
      name: "Senior Subject Specialist",
      active: true,
      category_name: "Teaching staff",
      category_active: true,
      attendance_category: "teaching",
      in_use: 1,
    },
  ],
};

const savePayload = {
  request_id: requestId,
  reason: "Completing the register record",
  institution_id: institution,
  person_id: null,
  expected_version: 0,
  name: "Zainab Bibi",
  father_name: "Gul Rahman",
  cnic: "12345-1234567-1",
  b_form: null,
  dob: "1994-04-12",
  gender: "Female",
  address: "Mir Ali bazaar, street 4",
  district: "North Waziristan",
  tehsil: "Mir Ali",
  designation_id: designation,
  mobile: "0300-1234567",
  additional_contact: null,
  employment_type: "Regular",
  bps: 16,
  personnel_number: null,
  appointment_date: "2018-09-01",
  posting_date: "2021-04-01",
  qualification: "MSc, B.Ed",
  specialization: "Mathematics",
  council: null,
  council_number: null,
  council_valid_until: null,
  duty_shift: null,
};

function fixture(data: unknown, context: AccessContext) {
  const getUser = vi.fn().mockResolvedValue({ data: { user: { id: user } }, error: null });
  const rpc = vi.fn(async (name: string) => ({
    data: name === "nwdcms_access_context" ? context : data,
    error: null,
  }));
  const scope = {
    client: { auth: { getUser }, rpc },
    headers: new Headers(),
  } as unknown as RequestSupabase;
  return {
    rpc,
    dependencies: {
      config: () => ({
        origin: "https://attendance.example",
        supabaseUrl: "https://project.supabase.co",
        publishableKey: "sb_publishable_test",
        secureCookies: true,
      }),
      client: () => scope,
    },
  };
}

const get = (path: string) => new Request("https://attendance.example/api/workspace/" + path);
const post = (path: string, body: unknown) =>
  new Request("https://attendance.example/api/workspace/" + path, {
    method: "POST",
    headers: { origin: "https://attendance.example", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("identity numbers", () => {
  it("formats digits as they are typed and rejects placeholder numbers", () => {
    expect(formatIdentity("1234512345671")).toBe("12345-1234567-1");
    expect(formatIdentity("12345")).toBe("12345");
    expect(formatIdentity("123451234")).toBe("12345-1234");
    // Extra digits and punctuation are discarded rather than carried through.
    expect(formatIdentity("12345-1234567-19999")).toBe("12345-1234567-1");
    expect(isRepeatedDigits("1111111111111")).toBe(true);
    expect(isValidIdentity("1111111-111111-1")).toBe(false);
    expect(isValidIdentity("12345-1234567-1")).toBe(true);
    expect(isValidIdentity("1234-1234567-1")).toBe(false);
  });
});

describe("employee contract", () => {
  it("requires the service record and keeps its dates and registration consistent", () => {
    for (const field of [
      "employment_type",
      "appointment_date",
      "posting_date",
      "qualification",
    ] as const)
      expect(employeeSaveSchema.safeParse({ ...savePayload, [field]: undefined }).success).toBe(
        false,
      );
    // A regular post needs its pay scale; daily wages need none.
    expect(employeeSaveSchema.safeParse({ ...savePayload, bps: null }).success).toBe(false);
    expect(
      employeeSaveSchema.safeParse({ ...savePayload, employment_type: "Daily wages", bps: null })
        .success,
    ).toBe(true);
    expect(employeeSaveSchema.safeParse({ ...savePayload, bps: 23 }).success).toBe(false);
    expect(
      employeeSaveSchema.safeParse({ ...savePayload, posting_date: "2017-01-01" }).success,
    ).toBe(false);
    // A council needs its number, and a number needs its council.
    expect(employeeSaveSchema.safeParse({ ...savePayload, council: "PMDC" }).success).toBe(false);
    expect(
      employeeSaveSchema.safeParse({ ...savePayload, council: "PMDC", council_number: "12345-P" })
        .success,
    ).toBe(true);
    expect(employeeSaveSchema.safeParse({ ...savePayload, duty_shift: "Afternoon" }).success).toBe(
      false,
    );
    expect(
      employeeSaveSchema.safeParse({ ...savePayload, personnel_number: "bad number!" }).success,
    ).toBe(false);
  });

  it("requires an identity number, a complete record and no invented fields", () => {
    expect(employeeSaveSchema.safeParse(savePayload).success).toBe(true);
    // Either a CNIC or a B-Form identifies the employee; neither is not enough.
    expect(employeeSaveSchema.safeParse({ ...savePayload, cnic: null }).success).toBe(false);
    expect(
      employeeSaveSchema.safeParse({ ...savePayload, cnic: null, b_form: "12345-1234567-1" })
        .success,
    ).toBe(true);
    for (const field of ["father_name", "address", "district", "tehsil", "dob"] as const)
      expect(employeeSaveSchema.safeParse({ ...savePayload, [field]: undefined }).success).toBe(
        false,
      );
    expect(employeeSaveSchema.safeParse({ ...savePayload, gender: "Other" }).success).toBe(false);
    expect(employeeSaveSchema.safeParse({ ...savePayload, cnic: "1111111111111" }).success).toBe(
      false,
    );
    // Photographs are not collected at this stage, so the route refuses one.
    expect(employeeSaveSchema.safeParse({ ...savePayload, photo_reference: "x.jpg" }).success).toBe(
      false,
    );
  });
  it("accepts only the four configuration actions", () => {
    const base = {
      request_id: requestId,
      reason: "Adding a designation",
      institution_id: institution,
    };
    expect(
      configureSchema.safeParse({
        ...base,
        action: "designation.add",
        category_id: category,
        name: "Head Teacher",
      }).success,
    ).toBe(true);
    expect(
      configureSchema.safeParse({ ...base, action: "category.add", name: "Support staff" }).success,
    ).toBe(true);
    expect(
      configureSchema.safeParse({
        ...base,
        action: "designation.status",
        id: designation,
        active: false,
      }).success,
    ).toBe(true);
    expect(
      configureSchema.safeParse({ ...base, action: "designation.remove", id: designation }).success,
    ).toBe(false);
    // A one-word reason is not an audit trail.
    expect(
      configureSchema.safeParse({
        ...base,
        reason: "fix",
        action: "category.add",
        name: "Support staff",
      }).success,
    ).toBe(false);
  });
});

describe("organization endpoints", () => {
  it("serves reference designations and an institution's configuration", async () => {
    const defaults = fixture(
      {
        rows: [
          {
            id: designation,
            kind: "school",
            name: "Senior Subject Specialist",
            category_name: "Teaching staff",
            attendance_category: "teaching",
          },
        ],
      },
      officePrincipal,
    );
    expect(
      (await handleWorkspaceRequest(get("org-defaults?kind=school"), defaults.dependencies)).status,
    ).toBe(200);
    // The reference list belongs to no institution, so an invented kind is the only gate.
    expect(
      (await handleWorkspaceRequest(get("org-defaults?kind=clinic"), defaults.dependencies)).status,
    ).toBe(400);
    const configuration = fixture(configurationRow, officePrincipal);
    expect(
      (
        await handleWorkspaceRequest(
          get("org-configuration?institution=" + institution),
          configuration.dependencies,
        )
      ).status,
    ).toBe(200);
    expect(
      (await handleWorkspaceRequest(get("org-configuration"), configuration.dependencies)).status,
    ).toBe(400);
  });

  it("lets an officer configure designations and refuses an institution account", async () => {
    const officer = fixture(configurationRow, officePrincipal);
    const body = {
      request_id: requestId,
      reason: "Adding the designation this school needs",
      institution_id: institution,
      action: "designation.add" as const,
      category_id: category,
      name: "Head Teacher",
    };
    expect(
      (await handleWorkspaceRequest(post("org-configure", body), officer.dependencies)).status,
    ).toBe(201);
    // The school manages its people, not the designation list.
    const school = fixture(configurationRow, institutionPrincipal);
    expect(
      (await handleWorkspaceRequest(post("org-configure", body), school.dependencies)).status,
    ).toBe(403);
  });

  it("lets an institution register employees and refuses an officer", async () => {
    const school = fixture(employeeRow, institutionPrincipal);
    expect(
      (await handleWorkspaceRequest(post("employee-save", savePayload), school.dependencies))
        .status,
    ).toBe(201);
    // Officers and the district read personnel; they never record them.
    const officer = fixture(employeeRow, officePrincipal);
    expect(
      (await handleWorkspaceRequest(post("employee-save", savePayload), officer.dependencies))
        .status,
    ).toBe(403);
  });

  it("re-checks the institution on every employee row it returns", async () => {
    const page = { rows: [employeeRow], total: 1, page: 1, page_size: 20, summary: listSummary };
    const own = fixture(page, institutionPrincipal);
    expect(
      (await handleWorkspaceRequest(get("employees?institution=" + institution), own.dependencies))
        .status,
    ).toBe(200);
    // A row for another institution is refused even though the database returned it.
    const outside = fixture(
      { ...page, rows: [{ ...employeeRow, institution_id: elsewhere }] },
      institutionPrincipal,
    );
    expect((await handleWorkspaceRequest(get("employees"), outside.dependencies)).status).toBe(403);
    const detail = fixture({ ...employeeRow, institution_id: elsewhere }, institutionPrincipal);
    expect(
      (await handleWorkspaceRequest(get("employee?id=" + person), detail.dependencies)).status,
    ).toBe(403);
  });

  it("answers the correct method only", async () => {
    const f = fixture(employeeRow, institutionPrincipal);
    expect((await handleWorkspaceRequest(post("employees", {}), f.dependencies)).status).toBe(405);
    expect((await handleWorkspaceRequest(get("employee-save"), f.dependencies)).status).toBe(405);
  });
});
