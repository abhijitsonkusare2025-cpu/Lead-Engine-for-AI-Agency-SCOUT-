#!/usr/bin/env node
// SessionStart hook (matcher "compact"). After /compact (or auto-compact), print the rules
// and data rules from CLAUDE.md. SessionStart stdout is added to Claude's context.

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const claudeMd = path.join(projectDir, "CLAUDE.md");

function section(text, start, end) {
  const i = text.indexOf(start);
  const j = text.indexOf(end);
  if (i === -1 || j === -1 || j < i) return "";
  return text.slice(i + start.length, j).trim();
}

if (!existsSync(claudeMd)) process.exit(0);

const text = readFileSync(claudeMd, "utf8");
const rules = section(text, "<!-- RULES:START -->", "<!-- RULES:END -->");
const dataRules = section(text, "<!-- DATA-RULES:START -->", "<!-- DATA-RULES:END -->");

const out = [
  "The conversation was just compacted. These project rules from CLAUDE.md still apply in full:",
  "",
  rules,
  "",
  dataRules,
  "",
  "Out of scope: messaging leads, bidding or posting on Freelancer/Reddit, LinkedIn scraping, CRM sync, billing.",
].join("\n");

process.stdout.write(out + "\n");
process.exit(0);
