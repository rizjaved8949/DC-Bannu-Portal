import { describe, expect, it } from "vitest";
import {
  facilityById,
  healthFacilities,
  staffByFacility,
  staffGroupOf,
  HEALTH_STAFF_UNMATCHED,
  DEMO_HEALTH,
  SUB_DIVISION_OF_TEHSIL,
  hrRosterSize,
} from "@/data/mock";
import { HEALTH_SOURCE, HEALTH_STAFF_SOURCE } from "@/data/health-source";

describe("DHO health register", () => {
  it("keeps the register's own totals", () => {
    expect(HEALTH_SOURCE).toHaveLength(330);
    expect(HEALTH_SOURCE.filter((r) => r.status === "Functional")).toHaveLength(247);
    expect(HEALTH_SOURCE.filter((r) => r.closureCause === "Security")).toHaveLength(19);
    expect(healthFacilities).toHaveLength(HEALTH_SOURCE.length);
    for (const f of healthFacilities) {
      expect(f.district).toBe("North Waziristan");
      expect(f.subDivision).toBe(SUB_DIVISION_OF_TEHSIL[f.healthSource!.tehsil]);
      expect(f.operational).toBe(f.healthSource!.status === "Functional");
    }
  });

  it("puts mother and child centres and labour suits in the female section", () => {
    for (const f of healthFacilities) {
      const expected = f.healthType === "MCH" || f.healthType === "L/S" ? "Female" : "Male";
      expect(f.section).toBe(expected);
    }
    expect(healthFacilities.filter((f) => f.section === "Female").length).toBeGreaterThan(70);
  });

  it("places every named person from the HR returns", () => {
    const attached = healthFacilities.reduce(
      (sum, f) => sum + (staffByFacility[f.id]?.length ?? 0),
      0,
    );
    expect(attached + HEALTH_STAFF_UNMATCHED.length).toBe(HEALTH_STAFF_SOURCE.length);
    // Real names and designations, copied from the returns.
    const dhq = staffByFacility[DEMO_HEALTH.district] ?? [];
    expect(dhq.length).toBeGreaterThan(0);
    for (const s of dhq) {
      expect(s.name.trim().length).toBeGreaterThan(1);
      expect(s.facilityId).toBe(DEMO_HEALTH.district);
    }
  });

  it("groups free-text designations from the returns", () => {
    expect(staffGroupOf("Dr.Jamshid Khan", "health")).toBe("doctor");
    expect(staffGroupOf("MO (Fixed Pay)", "health")).toBe("doctor");
    expect(staffGroupOf("Medical Specialist", "health")).toBe("doctor");
    expect(staffGroupOf("DISPENSOR", "health")).toBe("paramedic");
    expect(staffGroupOf("Dai", "health")).toBe("paramedic");
    expect(staffGroupOf("EPI Technician", "health")).toBe("paramedic");
    expect(staffGroupOf("Beshity/Sweeper", "health")).toBe("support");
    expect(staffGroupOf("Chowkidar", "health")).toBe("support");
    expect(staffGroupOf("Headmaster", "school")).toBe("head");
    expect(staffGroupOf("PST", "school")).toBe("teacher");
  });

  it("records sanctioned and filled posts, and names the headquarters hospital", () => {
    const main = facilityById[DEMO_HEALTH.district]!;
    expect(main.healthSource?.opd).toBe(true);
    expect(hrRosterSize(main)).toBeGreaterThan(20);
    const hq = facilityById[DEMO_HEALTH.headquarters]!;
    expect(hq.healthType).toBe("DHQ");
    // The HR returns do not include the headquarters hospital's own roster.
    expect(hrRosterSize(hq)).toBe(0);
    const withPosts = HEALTH_SOURCE.filter((r) => r.doctorsSanctioned != null);
    expect(withPosts.length).toBeGreaterThan(200);
  });
});
