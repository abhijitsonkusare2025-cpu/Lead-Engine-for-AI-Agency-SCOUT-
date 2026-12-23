# Scout: lead engine for an AI automation agency

Scout finds new clients for an AI automation agency, anywhere in the world. The user says
what they sell (an "offer"), which industries they want and which countries and cities to
search. That set of choices is a **mission**. Scout runs four small agents for each mission:

| # | Agent | Job | Main tools |
|---|-------|-----|------------|
| 1 | **Demand Watch** | Finds people asking right now for an automation, chatbot or AI agent to be built | Freelancer.com API, SerpAPI (`site:reddit.com`), Firecrawl, Claude |
| 2 | **Prospect** | Finds real businesses that match the ideal client ("dental clinics in Dubai") | SerpAPI (Google Maps), Firecrawl, Claude |
| 3 | **Enrich** | Finds the owner or manager and their work email, then checks the email is real | Firecrawl, Hunter, ZeroBounce, Claude |
| 4 | **Assess** | Scores each lead on Fit, Need, Can pay and Reachable, and saves a proof link for every point | Google PageSpeed, Firecrawl, SerpAPI, Claude |

Alerts go to the agency owner only: Telegram (instant), Resend (daily digest email), Twilio
WhatsApp (A-tier leads only). Scout never contacts a lead by itself.

The full agent design is in `docs/agent-definition.md` (readable) and
`docs/agent-definition.json` (the same design as data). What each API really returns is in
`docs/api-tests.md`. The end-to-end test is in `docs/e2e-test.md`.

## Stack

- Next.js (App Router) with TypeScript in strict mode, `src/` folder, `@/*` import alias
- Tailwind CSS for styling
- Supabase: Postgres, Auth (email + password) and Row Level Security
- `@anthropic-ai/sdk` for Claude, `zod` for every schema, `server-only` on every server module
- Playwright (`@playwright/test` and the Playwright MCP server) for end-to-end tests
- Prettier formats files; ESLint lints them
- Deployed on Vercel; agents run as small steps called by Vercel Cron

## Folder layout

```
src/
  app/
    (auth)/login/page.tsx
    (app)/missions/page.tsx            list + "New mission"
    (app)/missions/[id]/page.tsx       run status, leads for this mission
    (app)/leads/page.tsx               all leads, filter by tier / mission / country
    (app)/leads/[id]/page.tsx          lead detail: contacts, score, proof links
    (app)/demand/page.tsx              Demand Watch feed
    (app)/settings/page.tsx            offer, alert channels, budgets
    api/missions/route.ts              create mission
    api/missions/[id]/run/route.ts     queue a run
    api/cron/tick/route.ts             runs the next queued steps (Vercel Cron, CRON_SECRET)
    api/cron/demand-watch/route.ts     Demand Watch sweep
    api/cron/digest/route.ts           daily digest email
  agents/
    orchestrator.ts                    picks the next step, enforces budgets
    demand-watch/{index,prompts,schema}.ts
    prospect/{index,prompts,schema}.ts
    enrich/{index,prompts,schema}.ts
    assess/{index,prompts,schema,rubric}.ts
  lib/
    env.ts                             zod-checked env vars, server-only
    tools/<tool>.ts                    one file per external API (see "Tool files")
    tools/_shared.ts                   fetch with timeout, retry, usage logging, mock switch
    supabase/{server,browser,admin}.ts
    scoring/                           pure scoring functions (no I/O)
  components/
supabase/migrations/                   SQL migrations, one change per file
tests/fixtures/<tool>/*.json           trimmed real responses used by mock mode
e2e/                                   Playwright specs
scripts/test-apis.sh                   live API smoke test (run by /test-apis)
docs/                                  api-tests.md, agent-definition.*, e2e-test.md
```

<!-- RULES:START -->
## Rules (these always apply)

1. **Plan first.** Before you change code, write a short plan: the files you will touch, the
   tables you will change and how you will check the work. Wait for approval when the change
   touches more than 3 files, the database schema, or money (paid API calls).
2. **`npm run build` must pass** before you say a task is done. Also run `npm run lint` and
   `npm run typecheck`. If one fails, fix it; never hide errors with `any`, `@ts-ignore` or
   `eslint-disable` unless you explain why in a comment.
3. **Never read, print or edit `.env`, `.env.local` or any other real env file.** Only
   `.env.example` (key names, no values) may be read or changed. To add a key: add it to
   `.env.example` and to `src/lib/env.ts`, then ask the user to set the value.
4. **Secrets stay on the server.** API keys are only read in `src/lib/env.ts`, which imports
   `server-only`. Never put a secret in a `NEXT_PUBLIC_` variable, a client component, a log
   line, an error message, a stored URL or a test fixture. Strip `api_key`, `key` and `token`
   query params from any URL before you save or log it.
5. **RLS on every table.** Each migration that creates a table also enables Row Level
   Security and adds policies in the same file. User data is owned by `owner_id uuid
   references auth.users` and policies check `owner_id = auth.uid()`. The service role
   (secret) key is only used in cron routes and agent code, never in a request a browser
   can trigger without a session check.
6. **Every external API call goes through `src/lib/tools/<tool>.ts`.** No `fetch` to a
   third-party API anywhere else.
7. **Mock mode.** When `SCOUT_MOCK_APIS=true`, every tool returns fixtures from
   `tests/fixtures/<tool>/` and makes no network call. Tests and e2e always run in mock mode.
8. **Budgets.** Before a paid call, the orchestrator checks the mission budget and the
   `api_usage` table. Stop the run with status `budget_exhausted` rather than go over.
9. **Proof or no points.** A score point is only saved with an `evidence` row that has a
   public `source_url`, a short `snippet` and `captured_at`. No proof means 0 points.
10. **Claude output is checked.** Every Claude call uses a zod schema (structured outputs).
    Any URL in Claude's answer must appear in the input you gave it; drop claims whose URL
    does not.
11. **Small steps.** One agent step does one unit of work (one search page, one business, one
    email check) and must finish in under 60 seconds. Run state lives in Supabase so a run
    can resume after a crash or timeout.
12. **Use the subagents and skills.** New API: `/add-tool`. Schema change: the `db-architect`
    agent. Before a commit: the `code-reviewer` agent. UI flows: the `e2e-tester` agent.
    Before shipping: `/ship-it`.
13. **UI test ids.** Every interactive element and every lead row, score, and proof link has
    a `data-testid` (names are listed in `docs/e2e-test.md`).
<!-- RULES:END -->

<!-- DATA-RULES:START -->
## Data rules (from the API tests in docs/api-tests.md)

Re-run `/test-apis` when a rule looks wrong, and update `docs/api-tests.md` first, then this list.

- **Identity and duplicates.** A business is unique per owner by Google `place_id` (from
  SerpAPI Google Maps). If there is no `place_id`, use the normalized domain (lowercase, no
  `www.`, no path). Demand posts are unique by `(source, external_id)`.
- **SerpAPI Google Maps** returns up to 20 places per page in `local_results`; page with
  `start=0,20,40...` and stop at the mission's `max_places_per_query`. `website` is often
  missing: save `website = null` and record "no website" as a Need signal (with the Maps
  link as proof). Keep `rating`, `reviews`, `type`, `address`, `phone`, `gps_coordinates`.
- **Reddit** is searched through SerpAPI Google (`site:reddit.com` + buying phrases, `tbs=qdr:w`),
  then the thread is read with Firecrawl. Save the thread permalink as proof. Never post or reply.
- **Freelancer.com.** `time_submitted` is Unix seconds. Budget is in the project's own
  currency: save `budget_min`, `budget_max`, `currency_code`; do not convert. Link is
  `https://www.freelancer.com/projects/{seo_url}`. Only keep active, open, public projects.
  Save `type`: for `hourly` projects the budget is an hourly rate, so never compare it with the
  minimum deal size as a project total. Search works without `FREELANCER_OAUTH_TOKEN` (optional).
- **Firecrawl.** Use `onlyMainContent: true` and markdown output. At most 4 pages per
  business (home, about/team, contact, services), picked from the site map. Save page URLs
  as proof; do not save full page text longer than 20 KB.
- **Hunter.** Prefer `type = personal` emails whose `position` matches owner, founder,
  director, manager or partner. Email Finder results need `score >= 80`. A generic email
  (`info@`) is a fallback and is flagged `is_generic = true`. Keep Hunter's `sources[].uri`
  as proof.
- **ZeroBounce** decides reachability. `valid` = reachable. `catch-all` = risky (half points).
  `unknown` = check once more after 24 hours. `invalid`, `spamtrap`, `abuse`, `do_not_mail` =
  never store as a contact email; keep only the status and a hash. Do not spend a credit on
  an email Hunter already marks `invalid`.
- **PageSpeed.** Mobile strategy, performance category. `score` comes as 0 to 1: save it
  times 100 as an integer. Timeout 60 s. On failure save `null`, never 0.
- **Claude.** Default model `claude-opus-5-5` (env `CLAUDE_MODEL`). Use structured outputs
  (`client.messages.parse` + `zodOutputFormat`); set `output_config.effort` explicitly
  (`low` for classifying posts, `medium` for extraction and scoring notes). No assistant
  prefill and no forced `tool_choice` (both return 400 on current models). Always check
  `stop_reason`: on `refusal`, mark the item `needs_review` and move on.
- **Formats.** Phones in E.164 (libphonenumber-js). Countries ISO 3166-1 alpha-2. Currencies
  ISO 4217. All times `timestamptz` in UTC.
- **Alerts.** Telegram text max 4096 characters. Resend sends only from a verified domain.
  Twilio WhatsApp sandbox numbers must first send the join code; outside the 24-hour window
  only approved templates can be sent.
- **Personal data.** Store only work contact data that is public, with its source. Every
  contact has `source_url`. A "forget this contact" action deletes the contact and adds a
  hash of the email to `suppression_list` so it is never re-added.
<!-- DATA-RULES:END -->

## Tool files

Each `src/lib/tools/<tool>.ts`:
- starts with `import "server-only"`
- exports typed functions, one per endpoint used, with a zod schema for the response
  (parse with `.safeParse`; unknown extra fields are allowed)
- uses `_shared.ts` for timeout, retry with backoff on 429 and 5xx (max 3 tries), and one
  `api_usage` row per call (tool, endpoint, mission_id, status, units, ms)
- returns fixtures when `SCOUT_MOCK_APIS=true`
- throws `ToolError` with `{ tool, status, retryable }` and a message with no secrets

## Commands

- `npm run dev`: local dev server
- `npm run dev:mock`: dev server with `SCOUT_MOCK_APIS=true` (no paid calls)
- `npm run build`, `npm run lint`, `npm run typecheck`: must all pass
- `npm run test:e2e`: Playwright in mock mode
- `bash scripts/test-apis.sh [--live] [tool]`: live API smoke test (needs `.env.local`, which
  only the script reads)

## Out of scope (do not build unless the user changes this file)

- Sending messages to leads: no cold email, WhatsApp, SMS or DMs. Scout may draft an
  opening line; a human sends it.
- Bidding on Freelancer.com, posting or replying on Reddit, or logging in to any site as the user
- LinkedIn scraping, buying lead lists, scraping behind logins or CAPTCHAs
- CRM sync, payments and billing, team workspaces (v1 is one user per workspace)
- A mobile app
