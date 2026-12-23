---
name: add-tool
description: Add or rebuild one external API integration for Scout (SerpAPI, Firecrawl, Claude, Supabase, Freelancer, Hunter, ZeroBounce, PageSpeed, Telegram, Resend, Twilio WhatsApp, or a new one). Use when the user says /add-tool <name> or asks to connect a new API.
argument-hint: <tool-name> [what Scout needs from it]
---

# /add-tool $ARGUMENTS

Goal: a working, typed, mockable wrapper for the tool named in `$ARGUMENTS`, following the
"Tool files" section of `CLAUDE.md`.

## Steps

1. **Read** `CLAUDE.md`, the tool's section in `docs/api-tests.md`, and the agents that use
   it in `docs/agent-definition.md`. If the tool has no section in `docs/api-tests.md`,
   stop and ask the user to run `/test-apis <tool>` first (or to approve adding a section
   from the vendor's docs, marked "not yet tested").
2. **Plan** in under 10 lines: endpoints, function names, env vars, fixture files, and the
   credits each call costs. Show the plan and wait for "go" unless the user already said go.
3. **Delegate** the build to the `integration-builder` subagent with: the tool name, the
   endpoints, the response shapes from `docs/api-tests.md`, and the data rules that apply.
4. **Check** the result yourself:
   - `src/lib/tools/<tool>.ts` starts with `import "server-only"` and uses `callApi()`
   - mock mode returns `tests/fixtures/<tool>/*.json` and calls nothing
   - env vars are in `src/lib/env.ts` and `.env.example` (names only)
   - no secret can reach a log line or an error message
5. **Run** `npm run typecheck`, `npm run lint`, `npm run build`. Fix until all pass.
6. **Report**: files created, env vars the user must set in `.env.local`, cost per call,
   and the next step (usually: wire it into an agent, or `/test-apis <tool> --live`).
