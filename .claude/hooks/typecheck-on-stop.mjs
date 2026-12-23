#!/usr/bin/env node
// Stop hook. Runs the TypeScript compiler before Claude finishes.
// If there are type errors, exit 2 sends them back to Claude so it keeps working.
// stop_hook_active = true means Claude is already continuing because of this hook:
// then we let it stop, to avoid an endless loop.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
  });
}

let input = {};
try {
  input = JSON.parse(await readStdin());
} catch {
  // keep defaults
}

if (input.stop_hook_active) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const tsconfig = path.join(projectDir, "tsconfig.json");
const tscBin = path.join(projectDir, "node_modules", "typescript", "bin", "tsc");
if (!existsSync(tsconfig) || !existsSync(tscBin)) process.exit(0);

const result = spawnSync(process.execPath, [tscBin, "--noEmit", "--pretty", "false"], {
  cwd: projectDir,
  encoding: "utf8",
  timeout: 170000,
});

if (result.error) {
  process.stderr.write(`Type-check could not run: ${result.error.message}\n`);
  process.exit(0);
}

if (result.status !== 0) {
  const out = `${result.stdout || ""}${result.stderr || ""}`.trim();
  const lines = out.split(/\r?\n/);
  const shown = lines.slice(0, 40).join("\n");
  const more = lines.length > 40 ? `\n...and ${lines.length - 40} more lines` : "";
  process.stderr.write(
    `Type-check failed (tsc --noEmit). Fix these errors before finishing:\n${shown}${more}\n`
  );
  process.exit(2);
}

process.exit(0);
