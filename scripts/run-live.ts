import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const command = process.argv[2];
if (command !== "build" && command !== "dev") throw new Error("Use run-live.ts build or dev");
const result = spawnSync(
  process.execPath,
  [resolve("node_modules/vite/bin/vite.js"), command, ...process.argv.slice(3)],
  {
    stdio: "inherit",
    env: { ...process.env, NWD_APP_MODE: "live" },
    shell: false,
  },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
