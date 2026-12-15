import { randomInt } from "node:crypto";
import words from "./password-words.json";

/** Human-readable, unique-per-issue credentials; never derive them from a school code/name. */
export function newAccountPassword(): string {
  const selected = new Set<string>();
  while (selected.size < 3) selected.add(words[randomInt(words.length)]!);
  return `${[...selected].join("-")}${randomInt(1, 10)}!`;
}
