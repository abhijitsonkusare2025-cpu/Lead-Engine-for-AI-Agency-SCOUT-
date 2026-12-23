#!/usr/bin/env node
// PostToolUse hook. Formats the file Claude just edited with the project's own Prettier.
// Never fails the tool call: if Prettier is missing or the file type is unsupported, it skips.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs",
  ".json", ".css", ".scss", ".md", ".mdx", ".html", ".yml", ".yaml",
]);

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
  });
}

let input;
try {
  input = JSON.parse(await readStdin());
} catch {
  process.exit(0);
}

const filePath = input?.tool_input?.file_path;
if (!filePath || !existsSync(filePath)) process.exit(0);

const base = path.basename(filePath).toLowerCase();
if (base === ".env" || base.startsWith(".env.")) process.exit(0);
if (!EXTENSIONS.has(path.extname(filePath).toLowerCase())) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const prettierBin = path.join(projectDir, "node_modules", "prettier", "bin", "prettier.cjs");
if (!existsSync(prettierBin)) process.exit(0); // run: npm i -D prettier

const result = spawnSync(process.execPath, [prettierBin, "--write", "--log-level", "warn", filePath], {
  cwd: projectDir,
  encoding: "utf8",
  timeout: 25000,
});

if (result.status !== 0 && result.stderr) {
  // Show the problem to Claude without blocking (exit 0 keeps going; stderr goes to the log).
  process.stderr.write(`prettier could not format ${filePath}: ${result.stderr.slice(0, 500)}\n`);
}
process.exit(0);
