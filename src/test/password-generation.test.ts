// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newAccountPassword } from "@/lib/admin/password.server";
import words from "@/lib/admin/password-words.json";
describe("readable account passwords", () => {
  it("keeps the required length and character classes without ambiguous random character strings", () => {
    const samples = Array.from({ length: 1300 }, () => newAccountPassword());
    for (const password of samples) {
      expect(password.length).toBeGreaterThanOrEqual(16);
      expect(password).toMatch(/^[A-Z][a-z]+-[A-Z][a-z]+-[A-Z][a-z]+[1-9]!$/);
      const [first, second, last] = password.split("-");
      const third = last!.slice(0, -2);
      expect(words).toContain(first);
      expect(words).toContain(second);
      expect(first).not.toBe(second);
      expect(words).toContain(third);
      expect(new Set([first, second, third]).size).toBe(3);
    }
  });
});
