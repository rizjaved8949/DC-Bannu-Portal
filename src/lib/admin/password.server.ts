import { randomInt } from "node:crypto";

/** Short label and independent digits; never reuse a public institution code. */
export function newAccountPassword(
  kind: "district" | "office" | "school" | "hospital" = "school",
  section?: string | null,
): string {
  const prefix =
    kind === "district"
      ? "Dc"
      : kind === "office"
        ? section === "Male"
          ? "Male"
          : section === "Female"
            ? "Female"
            : "Office"
        : kind === "hospital"
          ? "Hospital"
          : "School";
  return `${prefix}@${randomInt(10000, 100000)}`;
}
