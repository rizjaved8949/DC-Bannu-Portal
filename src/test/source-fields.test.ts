import { describe, expect, it } from "vitest";
import { sourceFieldValue, sourceFieldLabel } from "@/lib/workspace/source-fields";
describe("readable complete source fields", () => {
  it("distinguishes missing figures, recorded zero and absent services", () => {
    expect(sourceFieldValue("students", 0)).toBe("0");
    expect(sourceFieldValue("students", null)).toBe("Not supplied");
    expect(sourceFieldValue("opd", false)).toBe("Not available");
    expect(sourceFieldValue("tehsilStated", false)).toBe("No — location wording retained below");
  });
  it("uses readable labels and keeps additional fields visible without estimating them", () => {
    expect(sourceFieldLabel("facilitySerial")).toBe("Matched facility source row");
    expect(sourceFieldLabel("additionalSourceField")).toBe("Additional Source Field");
    expect(sourceFieldValue("gender", "Girls")).toBe("Female");
    expect(sourceFieldValue("source", "male")).toBe("Male");
    expect(sourceFieldValue("lat", 32.987654321)).toBe("32.987654321");
  });
});
