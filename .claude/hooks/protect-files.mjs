#!/usr/bin/env node
// PreToolUse hook. Blocks:
//   - Edit / Write / MultiEdit / NotebookEdit on .env files or anything inside .git/
//   - Read of .env files
//   - Bash and PowerShell commands that touch .env files or the .git/ folder
//     (forward- or backslash paths)
// .env.example is allowed everywhere (it holds key names only).
// Exit code 2 blocks the tool call and shows stderr to Claude.

import path from "node:path";

const ALLOWED_ENV_FILES = new Set([".env.example"]);

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
  });
}

function block(reason) {
  process.stderr.write(`Blocked by .claude/hooks/protect-files.mjs: ${reason}\n`);
  process.exit(2);
}

function isEnvFile(filePath) {
  const base = path.basename(filePath.replace(/\\/g, "/")).toLowerCase();
  if (ALLOWED_ENV_FILES.has(base)) return false;
  return base === ".env" || base.startsWith(".env.");
}

function isInsideGitDir(filePath) {
  const parts = filePath.replace(/\\/g, "/").split("/");
  return parts.some((p) => p.toLowerCase() === ".git");
}

// Finds ".env" or ".env.<suffix>" used as a file name in a shell command.
// The char before must be a start, space, quote, slash or backslash, = < > | ; & ( , or `
// so "process.env.FOO", "$env:FOO" and "dotenv" do not match. Backslash covers Windows
// paths such as .\.env.local; comma covers PowerShell lists such as Get-Content a,.env.
function shellTouchesEnv(command) {
  const re = /(^|[\s"'`=<>|;&(,\/\\])(\.env(?:\.[A-Za-z0-9_.-]+)?)(?=$|[\s"'`;|&)<>,])/gi;
  let m;
  while ((m = re.exec(command)) !== null) {
    if (!ALLOWED_ENV_FILES.has(m[2].toLowerCase())) return m[2];
  }
  return null;
}

function shellTouchesGitDir(command) {
  return /(^|[\s"'`=<>|;&(,\/\\])\.git(?=$|[\/\\\s"'`;|&)<>,])/i.test(command);
}

const raw = await readStdin();
let input;
try {
  input = JSON.parse(raw);
} catch {
  process.exit(0); // not our job to fail on bad input
}

const tool = input.tool_name ?? "";
const ti = input.tool_input ?? {};

// Bash (Git Bash on Windows) and PowerShell (Claude Code's Windows shell tool) both pass
// the command line in tool_input.command.
if (tool === "Bash" || tool === "PowerShell") {
  const command = String(ti.command ?? "");
  const envHit = shellTouchesEnv(command);
  if (envHit) {
    block(`this command uses "${envHit}". Real env files hold secrets and must not be read or changed. Use .env.example for key names.`);
  }
  if (shellTouchesGitDir(command)) {
    block("this command touches the .git folder directly. Use git commands instead.");
  }
  process.exit(0);
}

const filePath = String(ti.file_path ?? ti.notebook_path ?? ti.path ?? "");
if (!filePath) process.exit(0);

if (isEnvFile(filePath)) {
  block(`"${path.basename(filePath)}" is a secret env file. Only .env.example may be read or edited.`);
}

if (tool !== "Read" && isInsideGitDir(filePath)) {
  block("files inside .git/ must not be edited.");
}

process.exit(0);
