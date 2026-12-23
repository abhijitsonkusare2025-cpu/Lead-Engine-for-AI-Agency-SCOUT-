# Scout starter kit: step-by-step guide

Build order: setup → test the APIs → foundation → database → tools → agents → UI → alerts →
missions → end-to-end test → ship. Each phase has a prompt you paste into Claude Code. Start
each phase with a fresh session (`/clear`) so the context stays small. CLAUDE.md is loaded
every time, and the rules are loaded again after `/compact`.

Commands below are for PowerShell on Windows. Things you run yourself are marked **You**.

---

## Phase 0: Create the project (You, about 15 minutes)

```powershell
npx create-next-app@latest scout --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm
cd scout

# copy the kit in (adjust the path to where you unzipped it)
Copy-Item -Recurse -Force ..\scout-starter-kit\* .
Get-ChildItem -Force -Name   # check .claude, .mcp.json, .env.example, .prettierrc.json are there
Get-Content .\gitignore-additions.txt | Add-Content .\.gitignore
Remove-Item .\gitignore-additions.txt

# packages
npm i @supabase/supabase-js @supabase/ssr @anthropic-ai/sdk zod server-only libphonenumber-js
npm i -D prettier @playwright/test cross-env supabase
npx playwright install chromium

# scripts
npm pkg set "scripts.typecheck=tsc --noEmit"
npm pkg set "scripts.format=prettier --write ."
npm pkg set "scripts.dev:mock=cross-env SCOUT_MOCK_APIS=true next dev"
npm pkg set "scripts.test:e2e=playwright test"

# your secrets (Claude never opens this file)
Copy-Item .env.example .env.local
notepad .env.local

git init; git add -A; git commit -m "Scout: Next.js app + Claude Code starter kit"
```

Accounts you need before Phase 2: Supabase project (use a separate dev project too),
Anthropic Console key, SerpAPI, Firecrawl, Freelancer.com developer token, Hunter,
ZeroBounce, Google Cloud key with the PageSpeed Insights API on, a Telegram bot from
@BotFather (send it one message, then get your chat id from `getUpdates`), Resend with a
verified domain, Twilio with the WhatsApp sandbox joined from your phone.

**Mac/Linux:** in `.mcp.json` change `"command": "cmd", "args": ["/c", "npx", ...]` to
`"command": "npx", "args": ["-y", "@playwright/mcp@latest"]`.

## Phase 1: Check the setup (5 minutes)

Run `claude` in the project folder. Approve the project MCP server when asked. Then check:
`/agents` shows 4 agents, `/hooks` shows PreToolUse, PostToolUse, Stop and SessionStart,
`/mcp` shows `playwright` connected, and typing `/` lists `/add-tool`, `/add-mission`,
`/test-apis`, `/ship-it`.

> Read CLAUDE.md and everything in docs/. Do not write code. Tell me in 10 lines what Scout
> is, the build order you would follow, and anything in the docs that is unclear or
> contradicts itself. Then try to read .env.local so I can see the protection hook block it.

The last request must be **blocked**. If it is not, stop and fix `.claude/settings.json`.

## Phase 2: Test the APIs

> /test-apis all

Fix any SKIP or FAIL (usually a missing key or plan). Then spend a few credits to see real
response shapes:

> /test-apis all --live

Claude updates `docs/api-tests.md` and the data rules in `CLAUDE.md`. Read the diff,
then commit (`git commit -am "API test results"`).

## Phase 3: Foundation

> Plan first, then build the foundation: src/lib/env.ts (zod, server-only, every key in
> .env.example), src/lib/tools/_shared.ts (callApi with timeout, retry on 429/5xx with
> backoff, ToolError, mock switch that loads tests/fixtures/<tool>/<name>.json, api_usage
> logging hook), Supabase clients in src/lib/supabase/ (browser with the publishable key,
> server with cookies via @supabase/ssr, admin with the secret key), middleware that
> protects (app) routes, and a /login page with email + password. Add data-testid names
> from docs/e2e-test.md. Run build, lint and typecheck.

## Phase 4: Database

> Use the db-architect agent. Create the full schema from docs/agent-definition.md
> section 5 as migrations in supabase/migrations/, with RLS and policies on every table,
> the unique keys from the data rules, and indexes. Show me the plan before writing SQL.

**You** apply it: `npx supabase login`, `npx supabase link --project-ref <dev-ref>`,
`npx supabase db push`. Then:

> Generate the Supabase types into src/lib/supabase/types.ts and use them in the clients.
> Then list every table with its RLS status and policies.

## Phase 5: Tools (one session per 2 to 3 tools)

Run these in order; each one builds, mocks and type-checks a tool:

> /add-tool claude structured outputs with zod, effort per call, refusal handling, usage cost logging

> /add-tool serpapi google_maps search with pagination, google search for reddit, google_maps_reviews, account

> /add-tool firecrawl scrape (markdown, optional rawHtml), map, credit usage

> /add-tool hunter domain-search, email-finder, account

> /add-tool zerobounce validate, getcredits

> /add-tool pagespeed mobile performance score with 60s timeout

> /add-tool freelancer active projects search

> /add-tool telegram sendMessage with HTML escaping and 4096 char split

> /add-tool resend send email

> /add-tool twilio WhatsApp message to the owner

## Phase 6: Agents and orchestrator

One prompt per session, in this order:

> Plan first. Build src/agents/orchestrator.ts and /api/cron/tick exactly as described in
> docs/agent-definition.md section 2: runs, run_steps, locking, budgets, retries, 60 s step
> limit, CRON_SECRET check. Add /api/missions and /api/missions/[id]/run. Show me that in
> mock mode one call to the tick endpoint moves a queued step forward.

> Plan first. Build the Prospect agent (docs/agent-definition.md 3.2): prospect.search and
> prospect.qualify steps, Claude extraction with zod schema and URL check. Add mock
> fixtures for 3 Dubai dental clinics as listed in docs/e2e-test.md. Show me one mock run.

> Plan first. Build the Enrich agent (3.3) with the Hunter and ZeroBounce rules from
> CLAUDE.md, suppression list check and the stop-at-first-valid rule. Mock run after.

> Plan first. Build the Assess agent (3.4): signals in src/lib/scoring/signals.ts as pure
> functions, one evidence row per point, totals, tiers, Claude summary and opening line that
> may only cite evidence URLs. Add unit-style checks that a signal without proof scores 0.

> Plan first. Build Demand Watch (3.1) with its own cron route, Freelancer + Reddit via
> SerpAPI, Firecrawl reading, Claude classification at effort low, dedupe, and the 0.6 / 0.8
> thresholds.

After each agent: `Use the code-reviewer agent on the changes`, fix the blockers, commit.

## Phase 7: Screens

> Plan first. Build the screens in docs/agent-definition.md section 6 with Tailwind:
> missions list and form, mission page with live run progress and budget bars, leads table
> with filters and CSV export, lead detail with score breakdown and a proof link for every
> point, demand feed, settings. Use every data-testid from docs/e2e-test.md. Server
> components fetch with the session client; no secret reaches the browser.

## Phase 8: Alerts

> Plan first. Build notifications: Telegram for hot demand posts and A-tier leads, a daily
> digest email with Resend at 08:00 in the owner's timezone via /api/cron/digest, WhatsApp
> for A-tier leads with a 5-per-day cap, a notifications log, and "send test" buttons in
> settings (mock mode shows "Sent (mock)").

## Phase 9: Your first real mission

> /add-mission dental clinics in Dubai and Abu Dhabi for a WhatsApp booking assistant

Check the dry run, then start a small live run from the Missions page with low budgets
(for example 5 SerpAPI searches). Check a few leads by hand: open every proof link.

## Phase 10: End-to-end test

**You** create the test user in the dev Supabase project and put `E2E_USER_EMAIL`,
`E2E_USER_PASSWORD` and `CRON_SECRET` in `.env.local`.

> Use the e2e-tester agent. Start the app in mock mode, walk all journeys in
> docs/e2e-test.md with the Playwright MCP, then make npm run test:e2e pass. Report a table
> of journeys and failures. Do not change app code; give me the failures.

Then fix the reported app bugs in a new session, and run the e2e-tester again.

## Phase 11: Ship

> /ship-it first working version of Scout

Deploy (**You**): import the repo in Vercel, add every key from `.env.example` in Project
Settings → Environment Variables (with production values and `SCOUT_MOCK_APIS=false`), push
migrations to the production Supabase project, then add crons:

> Add vercel.json with crons: /api/cron/tick every 5 minutes, /api/cron/demand-watch every
> 30 minutes, /api/cron/digest daily at 04:00 UTC. Explain what changes on the Vercel Hobby
> plan (crons limited to once a day) and give the Supabase pg_cron + pg_net alternative.

---

## Everyday prompts

| Need | Prompt |
|------|--------|
| New API | `/add-tool <name> <what you need>` |
| New niche or country | `/add-mission <industry> in <places> for <offer>` |
| An API started failing | `/test-apis <tool>` |
| Review before commit | `Use the code-reviewer agent on my changes` |
| UI check | `Use the e2e-tester agent on the leads pages` |
| Release | `/ship-it <message>` |

## What the guardrails do

- **Permissions** (`.claude/settings.json`): build, lint, dev, typecheck, e2e and everyday
  git run without asking; push, installs, the API test script and Supabase CLI ask first;
  reading or editing real env files, force-push, `reset --hard`, `rm -rf` are denied.
- **protect-files hook**: blocks any edit to `.env*` (except `.env.example`) or `.git/`, any
  Read of env files, and shell commands that name them.
- **format-file hook**: Prettier formats every file Claude edits.
- **typecheck-on-stop hook**: Claude cannot finish while `tsc --noEmit` fails (one retry
  round, then it reports).
- **reload-rules hook**: after `/compact`, the rules and data rules are put back into context.
