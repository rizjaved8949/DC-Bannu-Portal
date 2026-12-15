// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newAccountPassword } from "@/lib/admin/password.server";

describe("short labelled account passwords", () => {
  it.each([
    ["district", null, "Dc"],
    ["office", "Male", "Male"],
    ["office", "Female", "Female"],
    ["office", "Unspecified", "Office"],
    ["school", null, "School"],
    ["hospital", null, "Hospital"],
  ] as const)("uses the verified %s account label (%s)", (kind, section, prefix) => {
    for (let i = 0; i < 25; i++) {
      const password = newAccountPassword(kind, section);
      expect(password.length).toBeGreaterThanOrEqual(8);
      expect(password).toMatch(new RegExp(`^${prefix}@[1-9]\\d{4}$`));
    }
  });
});
