import { readFile, mkdir, open, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const root = resolve(import.meta.dirname, "..");
if (!process.argv.includes("--apply")) {
  console.log(
    "Dry run only. This command will use the DC account to create missing school/hospital accounts after the source import. Existing logins are skipped; every new account receives a unique password. Run npm run provision:institutions -- --apply after the database and admin server are ready.",
  );
  process.exit(0);
}
const origin = new URL(process.env["APP_ORIGIN"] ?? "");
if (
  origin.username ||
  origin.password ||
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash ||
  !(
    origin.protocol === "https:" ||
    (origin.protocol === "http:" && ["127.0.0.1", "localhost"].includes(origin.hostname))
  )
)
  throw new Error("Set APP_ORIGIN to the application's canonical secure origin.");
const credentials = z
  .object({ username: z.string().min(3), password: z.string().min(16) })
  .passthrough()
  .parse(
    JSON.parse(
      await readFile(resolve(root, "private/credentials/deputy-commissioner.json"), "utf8"),
    ),
  );
const directory = resolve(root, "private/credentials");
await mkdir(directory, { recursive: true });
const output = resolve(directory, "institution-logins.csv");
let exists = false;
try {
  await access(output);
  exists = true;
} catch (error) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
}
if (exists && !process.argv.includes("--resume"))
  throw new Error(
    "An institution credential export already exists. Use --resume to append only newly created logins; existing passwords will not be replaced.",
  );
const cookies = new Map<string, string>();
async function api(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${origin.origin}${path}`, {
    method: body === undefined ? "GET" : "POST",
    redirect: "manual",
    headers: {
      origin: origin.origin,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  for (const header of response.headers.getSetCookie()) {
    const pair = header.split(";")[0]!;
    const separator = pair.indexOf("=");
    if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      result && typeof result.message === "string"
        ? result.message
        : `Account request failed (${response.status}).`,
    );
  return result;
}
await api("/api/auth/login", { username: credentials.username, password: credentials.password });
const row = z
  .object({
    id: z.uuid(),
    name: z.string(),
    suggested_username: z.string(),
    account_id: z.uuid().nullable(),
  })
  .passthrough();
const pageSchema = z
  .object({ rows: z.array(row).max(20), total: z.number().int().nonnegative() })
  .passthrough();
const resultSchema = z
  .object({
    account: z.object({ username: z.string(), active: z.boolean() }).passthrough(),
    temporary_password: z.string().min(16),
  })
  .strict();
const file = await open(output, exists ? "a" : "wx", 0o600);
const quote = (value: string) =>
  '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';
let count = 0,
  skipped = 0;
const failures: { tenant_id: string; message: string }[] = [];
let writes = Promise.resolve();
try {
  if (!exists) await file.write("type,institution,username,password,active\n");
  for (const kind of ["school", "hospital"]) {
    for (let page = 1; ; page++) {
      const data = pageSchema.parse(await api(`/api/admin/tenants?kind=${kind}&page=${page}`));
      for (let start = 0; start < data.rows.length; start += 4) {
        const tasks = await Promise.allSettled(
          data.rows.slice(start, start + 4).map(async (tenant) => {
            if (tenant.account_id) {
              skipped++;
              return;
            }
            let created: z.infer<typeof resultSchema>;
            try {
              created = resultSchema.parse(
                await api("/api/admin/accounts", {
                  tenant_id: tenant.id,
                  username: tenant.suggested_username,
                  display_name: tenant.name.slice(0, 200),
                  reason:
                    "Initial institution account provisioning from the verified district register.",
                  request_id: randomUUID(),
                }),
              );
            } catch (error) {
              failures.push({
                tenant_id: tenant.id,
                message: error instanceof Error ? error.message : "Creation failed",
              });
              return;
            }
            // A disk failure must stop provisioning immediately, not lose more passwords.
            const line =
              [
                kind,
                tenant.name,
                created.account.username,
                created.temporary_password,
                String(created.account.active),
              ]
                .map(quote)
                .join(",") + "\n";
            writes = writes.then(async () => {
              await file.write(line);
              await file.sync();
            });
            await writes;
            count++;
            if (count % 20 === 0)
              console.log(
                `${count} new accounts saved privately; ${skipped} existing accounts preserved.`,
              );
          }),
        );
        const failed = tasks.find((task) => task.status === "rejected");
        if (failed?.status === "rejected") throw failed.reason;
      }
      if (page * 20 >= data.total) break;
    }
  }
} finally {
  await file.close();
  await api("/api/auth/logout", {}).catch(() => {});
}
if (failures.length)
  await writeFile(
    resolve(directory, "provisioning-errors.json"),
    JSON.stringify(failures, null, 2),
    { mode: 0o600 },
  );
console.log(
  `Finished: ${count} new accounts, ${skipped} existing accounts preserved, ${failures.length} failures. Credentials are in private/credentials/institution-logins.csv; no passwords were printed.`,
);
if (failures.length) process.exitCode = 1;
