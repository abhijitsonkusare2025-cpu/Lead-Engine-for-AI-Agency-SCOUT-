# Scout agent definition

The same design as data is in `agent-definition.json`. If the two disagree, update both.

## 1. What the user gives Scout

| Input | Example |
|-------|---------|
| Offer (what you sell) | "WhatsApp booking assistant and missed-call text back for clinics" |
| Industries | Dental clinics, physiotherapy clinics |
| Locations | AE/Dubai, AE/Abu Dhabi, GB/London |
| Minimum deal size | 1,500 USD |
| Alert channels | Telegram, email digest, WhatsApp |
| Budgets per run | 30 SerpAPI searches, 200 Firecrawl pages, 25 Hunter searches, 50 ZeroBounce credits, 2 USD of Claude |

One offer + industries + locations + budgets = a **mission**. `/add-mission` creates a
preset with search queries and scoring signals for a niche.

## 2. How a run flows

```
  User clicks "Run mission"
          │
          ▼
  runs + run_steps (queued)  ◄────────── Vercel Cron /api/cron/tick (every 5 min)
          │                                         │
          ▼                                         ▼
  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
  │  PROSPECT    │──►│   ENRICH     │──►│   ASSESS     │──►│   NOTIFY     │
  │ SerpAPI Maps │   │ Firecrawl    │   │ PageSpeed    │   │ Telegram     │
  │ Firecrawl    │   │ Claude       │   │ SerpAPI revs │   │ Resend       │
  │ Claude       │   │ Hunter       │   │ Firecrawl    │   │ Twilio WA    │
  └──────────────┘   │ ZeroBounce   │   │ Claude       │   └──────────────┘
                     └──────────────┘   └──────────────┘
  DEMAND WATCH runs on its own cron (every 30 min):
  Freelancer.com + SerpAPI(site:reddit.com) → Firecrawl → Claude → demand_posts → Assess → Telegram
```

The **orchestrator** (`src/agents/orchestrator.ts`) is plain code, not an LLM. Each tick it:

1. takes up to 10 queued steps and locks them,
2. checks the mission budget and `api_usage` for the step's tool (over budget → run status
   `budget_exhausted`),
3. runs the step (one unit of work, under 60 s),
4. saves outputs and queues the next steps,
5. retries retryable errors up to 3 times with backoff, then marks the step `failed` and moves on,
6. marks the run `done` when nothing is left, then sends alerts.

Claude is used inside steps for judgement (classify, extract, summarize). Code decides
the flow, the budgets and the points. This keeps runs cheap, repeatable and testable.

## 3. The four agents

### 3.1 Demand Watch
- **Goal**: people asking right now for an automation, chatbot or AI agent to be built.
- **Tools**: Freelancer.com API, SerpAPI (Google, `site:reddit.com`, past week), Firecrawl, Claude, Telegram.
- **Steps**
  1. Freelancer active projects for each query, newer than the last sweep.
  2. Reddit threads via SerpAPI Google search; read each new one with Firecrawl.
  3. Claude (effort `low`) returns `{ is_buyer_request, what_they_want, budget_mentioned, urgency, matches_offer 0-1, reason }`.
  4. Save posts with `matches_offer >= 0.6`; Telegram alert if `>= 0.8`.
- **Never**: reply, bid, or message the poster.

### 3.2 Prospect
- **Goal**: real businesses that match the ideal client.
- **Tools**: SerpAPI Google Maps, Firecrawl, Claude.
- **Steps**: Maps search per query × location (20 per page) → upsert by `place_id` → drop
  excluded types and closed places → map + scrape home page → Claude checks industry match
  and extracts services, number of locations and booking method, each claim with its URL.

### 3.3 Enrich
- **Goal**: the owner or manager and a verified work email.
- **Tools**: Firecrawl, Claude, Hunter, ZeroBounce.
- **Steps**: scrape about/team/contact → Claude extracts people with role and source URL →
  Hunter domain search, then email finder for decision makers without an email (score ≥ 80)
  → skip suppressed and Hunter-invalid emails → ZeroBounce the best 1–2 → save contacts.
- **Stop** as soon as one `valid` decision-maker email is found.

### 3.4 Assess
- **Goal**: a 0–100 score (4 checks × 25) with a proof link for every point.
- **Tools**: PageSpeed, SerpAPI (Maps reviews), Firecrawl, Claude.
- **Steps**: collect signals → pure scoring functions in `src/lib/scoring/` create one
  evidence row per point → Claude writes a short summary and one suggested opening line,
  citing only evidence URLs → tier A ≥ 75, B 55–74, C < 55.

| Check | Signals (points) | Proof |
|-------|------------------|-------|
| Fit | industry match (10), location match (5), 50+ reviews (5), has website (5) | Maps listing, website |
| Need | no chat widget (8), no online booking (6), mobile PageSpeed < 50 (6), reviews mention phone/waiting (5) | home page, booking page, pagespeed.web.dev link, review link + quote |
| Can pay | 100+ reviews (8), premium services listed (7), several locations (5), hiring page (5) | Maps listing, services page, locations page, careers page |
| Reachable | valid decision-maker email (15, catch-all 7), phone in E.164 (5), contact page (5) | Hunter source URI + ZeroBounce status, Maps/contact page |

Demand posts: Need = 25 (explicit request, post URL), Can pay = 15 if the budget meets the
minimum deal size (8 for any stated budget), Reachable = 10 (reply through the platform).

## 4. Alerts (owner only)

| Channel | When |
|---------|------|
| Telegram | Hot demand post (match ≥ 0.8), new A-tier lead |
| Resend email | Daily digest 08:00 owner time: new A/B leads, demand posts, spend this week |
| Twilio WhatsApp | A-tier lead only, max 5 per day |

## 5. Data model (Supabase)

All tables have `id uuid`, `owner_id uuid → auth.users`, `created_at`, RLS on, and policies
`owner_id = (select auth.uid())`.

| Table | Key columns |
|-------|-------------|
| `profiles` | `owner_id` (unique), `display_name`, `timezone`, `alert_channels jsonb` |
| `offers` | `title`, `description`, `min_deal_amount`, `min_deal_currency` |
| `missions` | `offer_id`, `name`, `preset_slug`, `industries text[]`, `locations jsonb`, `signals jsonb`, `budgets jsonb`, `status` |
| `runs` | `mission_id`, `status` (queued/running/done/failed/budget_exhausted), `started_at`, `finished_at`, `stats jsonb` |
| `run_steps` | `run_id`, `kind`, `target_id`, `status`, `attempts`, `locked_at`, `error`, `priority` |
| `businesses` | `mission_id`, `place_id`, `name`, `domain`, `website`, `phone_e164`, `country`, `city`, `address`, `rating`, `reviews_count`, `maps_url`, `types text[]`, `status` |
| `business_pages` | `business_id`, `url`, `kind` (home/about/contact/services/careers), `markdown` (≤ 20 KB), `fetched_at`, `http_status` |
| `contacts` | `business_id`, `full_name`, `role`, `is_decision_maker`, `email`, `email_status`, `is_generic`, `source_url` |
| `email_checks` | `contact_id`, `provider`, `status`, `sub_status`, `checked_at` |
| `demand_posts` | `source` (freelancer/reddit), `external_id`, `url`, `title`, `body_excerpt`, `budget_min`, `budget_max`, `currency_code`, `posted_at`, `classification jsonb`, `match_score` |
| `assessments` | `business_id` or `demand_post_id`, `fit`, `need`, `can_pay`, `reachable`, `total`, `tier`, `summary`, `opening_line`, `model` |
| `evidence` | `assessment_id`, `check` (fit/need/can_pay/reachable), `signal_id`, `points`, `source_url`, `snippet`, `captured_at` |
| `api_usage` | `tool`, `endpoint`, `mission_id`, `run_id`, `status`, `units`, `usd_cost`, `ms` |
| `notifications` | `channel`, `kind`, `target_id`, `status`, `sent_at`, `error` |
| `suppression_list` | `email_hash`, `reason` |

## 6. Screens

| Route | Shows |
|-------|-------|
| `/missions` | Missions list, "New mission", last run status, spend |
| `/missions/[id]` | Live run progress per agent, budget bars, leads found |
| `/leads` | All leads, filter by tier, mission, country, check; export CSV |
| `/leads/[id]` | Business, contacts with email status, score with each point and its proof link, summary, opening line (copy button) |
| `/demand` | Demand posts with match score, budget, link |
| `/settings` | Offer, alert channels (with "send test"), default budgets, forget a contact |
