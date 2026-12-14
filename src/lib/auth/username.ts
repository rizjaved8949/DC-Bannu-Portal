import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(64)
  .regex(
    /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/,
    "Use letters, numbers, dots, hyphens or underscores.",
  );

/** Reserved internal Auth identifier. No mail is sent to this domain and no
 * anonymous username-to-personal-email lookup is exposed.
 */
export function usernameAuthIdentifier(username: string): string {
  return `${usernameSchema.parse(username)}@accounts.nwdconnect.invalid`;
}
