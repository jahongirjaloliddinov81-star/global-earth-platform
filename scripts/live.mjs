// Cross-platform way to set LIVE=1 for the provider integration tests.
import { spawnSync } from "node:child_process";
process.exit(spawnSync("npx", ["vitest", "run", "--reporter=verbose"], { stdio: "inherit", shell: true, env: { ...process.env, LIVE: "1" } }).status ?? 1);
