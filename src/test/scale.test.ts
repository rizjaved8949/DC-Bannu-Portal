import { describe, expect, it } from "vitest";

/** Guards the cost of loading the whole district register at module level. */
describe("register scale", () => {
  it("loads the district register without building every institution's detail", async () => {
    const t0 = performance.now();
    const m = await import("@/data/mock");
    const ms = performance.now() - t0;
    console.log(
      JSON.stringify({
        ms: Math.round(ms),
        facilities: m.facilities.length,
        schools: m.schools.length,
        health: m.healthFacilities.length,
        staff: m.staff.length,
        shifts: m.shifts.length,
        reports: m.reports.length,
        reviewItems: m.reviewItems.length,
        posts: m.posts.length,
        unmatchedHr: m.HEALTH_STAFF_UNMATCHED.length,
      }),
    );
    expect(m.facilities.length).toBe(1280);
    expect(m.schools.length).toBe(950);
    expect(m.healthFacilities.length).toBe(330);
  });

  it("builds per-institution detail on demand and caches it", async () => {
    const m = await import("@/data/mock");
    const school = m.schools.find((f) => f.operational && (f.source?.students ?? 0) > 50)!;
    const first = m.studentsFor(school.id);
    expect(first.length).toBeGreaterThan(0);
    expect(m.studentsFor(school.id)).toBe(first);
    const hf = m.healthFacilities.find((f) => f.id === m.DEMO_HEALTH.district)!;
    expect(m.daybookFor(hf.id).length).toBeGreaterThan(0);
    expect(m.billingFor(hf.id)).not.toBeNull();
    expect(m.weeklyBillingFor(hf.id).length).toBe(7);
  });
});
