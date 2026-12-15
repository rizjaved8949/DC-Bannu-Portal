import { randomInt } from "node:crypto";
import words from "./password-words.json";

/** Human-readable, unique-per-issue credentials; never derive them from a school code/name. */
export function newAccountPassword(): string {
  const first = randomInt(words.length);
  const offset = randomInt(1, words.length);
  return `${words[first]}-${words[(first + offset) % words.length]}-${randomInt(100000, 1000000)}!`;
}
