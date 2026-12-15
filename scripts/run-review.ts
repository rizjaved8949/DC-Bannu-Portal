import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const result = spawnSync(process.execPath, [resolve("scripts/run-live.ts"), "dev", "--port", "8082"], {
  stdio: "inherit",
  shell: false,
  env: { ...process.env, NWD_LOCAL_REVIEW: "1", APP_ORIGIN: "http://127.0.0.1:8082" },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
