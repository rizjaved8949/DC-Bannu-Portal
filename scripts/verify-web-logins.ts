/** Read-only website checks: one account per login type; --all explicitly opts into the inventory. */
import assert from "node:assert/strict";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const origin = new URL(process.env.WEB_TEST_ORIGIN ?? "https://nwdconnect.vercel.app").origin;
assert.ok(origin === "https://nwdconnect.vercel.app" || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const issue = JSON.parse(
  await readFile(resolve(root, "private/credentials/readable-password-rotation.json"), "utf8"),
);
assert.ok(issue.complete && issue.verified_at && issue.scheme === "three-words-one-digit");
assert.equal(issue.accounts.length, 1283);
assert.equal(new Set(issue.accounts.map((a: Account) => a.password)).size, 1283);
assert.equal(new Set(issue.accounts.map((a: Account) => a.user_id)).size, 1283);
interface Account {
  user_id: string;
  tenant_id: string;
  username: string;
  password: string;
  kind: string;
}
interface Result {
  user_id: string;
  kind: string;
  checked_at: string;
}
const all = process.argv.includes("--all");
const accounts: Account[] = all
  ? issue.accounts
  : [
      ...issue.accounts.filter((account: Account) => ["district", "office"].includes(account.kind)),
      ...["school", "hospital"].map((kind) =>
        issue.accounts.find((account: Account) => account.kind === kind),
      ),
    ];
const total = accounts.length;
assert.equal(total, all ? 1283 : 5);
const path = resolve(root, `private/review/${all ? "all" : "role"}-web-logins.json`);
await mkdir(resolve(root, "private/review"), { recursive: true });
let report: {
  batch_id: string;
  origin: string;
  complete: boolean;
  passed: Result[];
  failures: { user_id: string; step: string }[];
} = {
  batch_id: issue.batch_id,
  origin,
  complete: false,
  passed: [],
  failures: [],
};
try {
  const previous = JSON.parse(await readFile(path, "utf8"));
  if (
    all &&
    !process.argv.includes("--fresh") &&
    previous.batch_id === issue.batch_id &&
    previous.origin === origin
  )
    report = previous;
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}
let saving = Promise.resolve();
function save() {
  const snapshot = JSON.stringify(report, null, 2) + "\n";
  saving = saving.then(async () => {
    await writeFile(path + ".tmp", snapshot);
    await rename(path + ".tmp", path);
  });
  return saving;
}
// Below the documented 150 token requests / 5 minutes. All workers share this gate.
let nextLogin = Date.now();
async function loginSlot() {
  const slot = Math.max(Date.now(), nextLogin);
  nextLogin = slot + 2300;
  await pause(Math.max(0, slot - Date.now()));
}
const initial = await fetch(origin + "/login", { redirect: "manual" });
assert.equal(initial.status, 200, "Published login page must be available");
assert.match(await initial.text(), /District Management System/);
const done = new Set(report.passed.map((a) => a.user_id));
const queue: Account[] = accounts.filter((a: Account) => !done.has(a.user_id));
// Check administrative scopes first; never creates business records.
queue.sort(
  (a, b) =>
    Number(["district", "office"].includes(b.kind)) -
    Number(["district", "office"].includes(a.kind)),
);
report.failures = [];
await save();
async function check(account: Account) {
  let step = "login";
  const cookies = new Map<string, string>();
  async function call(path: string, form?: URLSearchParams) {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (path === "/api/auth/login") await loginSlot();
      const response = await fetch(origin + path, {
        method: form ? "POST" : "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(60000),
        headers: {
          origin,
          cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
          ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        },
        ...(form ? { body: form } : {}),
      });
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";")[0]!;
        const at = pair.indexOf("=");
        cookies.set(pair.slice(0, at), pair.slice(at + 1));
      }
      if (response.status === 429 || [502, 503, 504].includes(response.status)) {
        const retry = response.headers.get("retry-after");
        const delay =
          retry && /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : retry
              ? Date.parse(retry) - Date.now()
              : 60000;
        await response.body?.cancel();
        // Preserve the shared quota instead of moving requests to another IP or weakening limits.
        nextLogin = Math.max(nextLogin, Date.now() + Math.max(60000, delay));
        await pause(Math.max(60000, delay));
        continue;
      }
      return response;
    }
    throw new Error("Temporary availability/rate limit retry budget exhausted");
  }
  try {
    const signedIn = await call(
      "/api/auth/login",
      new URLSearchParams({ username: account.username, password: account.password }),
    );
    assert.equal(signedIn.status, 303);
    assert.equal(signedIn.headers.get("location"), "/");
    step = "verified session and exact membership";
    const session = await call("/api/auth/session");
    assert.equal(session.status, 200);
    assert.match(session.headers.get("cache-control") ?? "", /no-store/);
    const { principal } = await session.json();
    assert.equal(principal.user_id, account.user_id);
    assert.equal(principal.memberships.length, 1);
    assert.equal(principal.memberships[0].tenant_id, account.tenant_id);
    assert.equal(principal.memberships[0].tenant_kind, account.kind);
    step = "protected workspace page";
    const page = await call("/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /District Management System/);
    step = "scoped register counts";
    const summary = await call("/api/workspace/summary");
    assert.equal(summary.status, 200);
    const data = await summary.json();
    const school =
      account.kind === "district"
        ? 950
        : account.kind === "office"
          ? principal.memberships[0].tenant_name.includes("Female")
            ? 478
            : 472
          : Number(account.kind === "school");
    const hospital =
      account.kind === "district"
        ? 330
        : account.kind === "office"
          ? principal.memberships[0].tenant_name.includes("Female")
            ? 82
            : 245
          : Number(account.kind === "hospital");
    assert.equal(data.schools, school);
    assert.equal(data.hospitals, hospital);
    if (["school", "hospital"].includes(account.kind)) {
      step = "own attendance roster";
      const rosterResponse = await call(
        `/api/attendance/roster?institution=${account.tenant_id}&date=${data.reporting_date}`,
      );
      assert.equal(rosterResponse.status, 200);
      const roster = await rosterResponse.json();
      assert.equal(roster.institution_id, account.tenant_id);
      assert.equal(roster.can_manage_names, true);
      assert.ok(
        roster.rows.every(
          (r: { institution_id: string }) => r.institution_id === account.tenant_id,
        ),
      );
      step = "other institution access denied";
      const foreign = issue.accounts.find(
        (a: Account) => a.kind === account.kind && a.tenant_id !== account.tenant_id,
      );
      assert.equal((await call(`/api/workspace/institution?id=${foreign.tenant_id}`)).status, 403);
    }
    step = "logout";
    const logout = await call("/api/auth/logout", new URLSearchParams());
    assert.equal(logout.status, 303);
    assert.equal(logout.headers.get("location"), "/login");
    step = "session revoked";
    assert.equal((await call("/api/auth/session")).status, 401);
    step = "workspace protected after logout";
    const locked = await call("/");
    assert.equal(locked.status, 303);
    const loginRedirect = new URL(locked.headers.get("location")!, origin);
    assert.equal(loginRedirect.origin, origin);
    assert.equal(loginRedirect.pathname, "/login");
    assert.ok([null, "session_expired"].includes(loginRedirect.searchParams.get("error")));
    report.passed.push({
      user_id: account.user_id,
      kind: account.kind,
      checked_at: new Date().toISOString(),
    });
  } catch (error) {
    // Assertions contain response status/IDs/counts only; never response bodies or passwords.
    if (error instanceof assert.AssertionError)
      console.log(`Check stopped at ${step}: ${error.message}`);
    report.failures.push({ user_id: account.user_id, step });
    // Attempt to dispose of any test-only session without masking the original failure.
    try {
      await call("/api/auth/logout", new URLSearchParams());
    } catch {
      /* no credentials logged */
    }
  }
  await save();
  if ((report.passed.length + report.failures.length) % 16 === 0 || report.failures.length) {
    console.log(
      `Website checks: ${report.passed.length}/${total} passed; ${report.failures.length} failed. No credentials printed.`,
    );
  }
}
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (queue.length) {
      if (report.failures.length) return; // Fail fast; saved passes can be resumed after diagnosing.
      await check(queue.shift()!);
    }
  }),
);
const verifiedIds = new Set(report.passed.map((account) => account.user_id));
report.complete =
  report.passed.length === total &&
  verifiedIds.size === total &&
  accounts.every((account) => verifiedIds.has(account.user_id)) &&
  report.failures.length === 0;
await save();
console.log(
  `Website verification ${report.complete ? "complete" : "incomplete"}: ${report.passed.length}/${total} passed; ${report.failures.length} failed.`,
);
if (!report.complete) process.exitCode = 1;
