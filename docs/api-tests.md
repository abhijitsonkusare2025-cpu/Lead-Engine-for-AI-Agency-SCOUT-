# Scout API tests

What each external API really returns, and the rules Scout follows because of it.
`/test-apis` runs `scripts/test-apis.sh` and updates this file. The data rules in
`CLAUDE.md` are the short version of the "Rules learned" lines below.

**Status legend:** `not yet tested` = written from the vendor's docs, check it with
`/test-apis <tool> --live`. `tested YYYY-MM-DD` = confirmed with a real call.

Never paste keys, real people's names or real emails into this file. Use field names, types
and fake examples only.

## Summary

| Tool | Used by | Free check | Live check (cost) | Status | Quota left |
|------|---------|------------|-------------------|--------|-----------|
| SerpAPI | Prospect, Demand Watch, Assess | `account.json` | 1 Maps search + 1 Google search (2 searches) | not yet tested | |
| Firecrawl | Prospect, Enrich, Assess, Demand Watch | `team/credit-usage` | scrape example.com (1 credit) | not yet tested | |
| Claude API | all agents | `GET /v1/models` | 1 short message (a few tokens) | not yet tested | |
| Supabase | everything | `auth/v1/health`, `rest/v1/` | none | tested 2026-12-23 (free) | n/a |
| Freelancer.com | Demand Watch | active projects search | same (free) | tested 2026-12-23 (free, no token) | n/a |
| Hunter | Enrich | `account` | 1 domain search (1 search) | not yet tested | |
| ZeroBounce | Enrich | `getcredits` | validate sandbox address (0 credits expected) | not yet tested | |
| PageSpeed | Assess | runPagespeed example.com | same (free, quota per day) | not yet tested | |
| Telegram | alerts | `getMe` | 1 message to owner | not yet tested | |
| Resend | daily digest | `domains` | 1 email to owner | not yet tested | |
| Twilio WhatsApp | A-tier alerts | `Balance.json` | 1 WhatsApp to owner | not yet tested | |

---

## SerpAPI

Status: not yet tested

- **Endpoints Scout uses**
  - `GET https://serpapi.com/search.json?engine=google_maps&type=search&q=<query>&ll=@<lat>,<lng>,<zoom>z&start=<0,20,40..>&api_key=...`
  - `GET https://serpapi.com/search.json?engine=google&q=site:reddit.com ...&tbs=qdr:w&api_key=...`
  - `GET https://serpapi.com/search.json?engine=google_maps_reviews&place_id=<id>&api_key=...` (Assess: review text for Need signals)
  - `GET https://serpapi.com/account.json?api_key=...` (free: plan and searches left)
- **Fields Scout uses (Maps)** `local_results[]`: `title`, `place_id`, `data_id`, `address`,
  `phone` (optional), `website` (optional), `rating` (optional), `reviews` (optional, count),
  `type`, `types[]`, `gps_coordinates.latitude/longitude`. `serpapi_pagination.next` when more pages exist.
- **Fields Scout uses (Google)** `organic_results[]`: `title`, `link`, `snippet`, `date` (optional).
- **Cost** 1 search credit per request that is not served from SerpAPI's cache.
- **Your result** _(filled by /test-apis: HTTP, time, searches left, surprises)_
- **Rules learned**
  - Up to 20 places per page; paginate with `start` in steps of 20.
  - `website` and `phone` are often missing: never fail on that.
  - Deduplicate by `place_id`.
  - Store the Google Maps URL for the place as proof for Fit and Can-pay points.

## Firecrawl

Status: not yet tested

- **Endpoints** `POST https://api.firecrawl.dev/v2/scrape` body
  `{ "url", "formats": ["markdown"], "onlyMainContent": true }`;
  `POST /v2/map` body `{ "url" }` (list a site's URLs); `GET /v2/team/credit-usage` (free).
  Header `Authorization: Bearer <key>`.
- **Fields** `success`, `data.markdown`, `data.metadata.title`, `data.metadata.sourceURL`,
  `data.metadata.statusCode`; map returns `links[]`.
- **Cost** about 1 credit per scraped page; map is cheap. Check your plan.
- **Your result** _(…)_
- **Rules learned**
  - `onlyMainContent: true`, markdown only, at most 4 pages per business.
  - Pick pages from `/map` by path: `/`, `about|team|our-team|doctors`, `contact`, `services|pricing`.
  - Detect a chat widget / booking system from the raw HTML or scripts list if markdown misses it
    (request `formats: ["markdown","rawHtml"]` on the home page only).
  - A non-200 `metadata.statusCode` means the site is down or blocks bots: record it, no retry loop.

## Claude API

Status: not yet tested

- **How Scout calls it** `@anthropic-ai/sdk`, `client.messages.parse({ model, max_tokens,
  output_config: { effort, format: zodOutputFormat(Schema) }, messages })`.
  Model from `CLAUDE_MODEL`, default `claude-opus-5-5`.
- **Fields** `parsed_output` (typed by the zod schema), `stop_reason`, `usage.input_tokens`,
  `usage.output_tokens`.
- **Cost** per token; log `usage` in `api_usage` with the USD cost.
- **Your result** _(…)_
- **Rules learned**
  - Set `output_config.effort` on every call (`low` for classification, `medium` for extraction).
  - No assistant prefill, no forced `tool_choice` (both 400 on current models).
  - `stop_reason === "refusal"` → mark item `needs_review`, do not retry in a loop.
  - Put the stable instructions first and the business data last so prompt caching works.
  - Check every URL in the output exists in the input.

## Supabase

Status: tested 2026-12-23 (free checks)

- **Checks** `GET <url>/auth/v1/health` with the publishable key; `GET <url>/rest/v1/` with the secret key.
- **Your result** 2026-12-23: auth health 200 in 1.4 s, body `{ version, name: "GoTrue", description }`
  (GoTrue v2.200.0). REST with the secret key 200 in 1.5 s, OpenAPI 2.0 document. No tables
  yet; the only path besides `/` is `/rpc/rls_auto_enable`, a function Supabase created in
  the project (not ours). Leave it alone; our migrations still enable RLS explicitly.
- **Rules learned**
  - Browser and server-with-session clients use the publishable key; RLS protects data.
  - The secret key bypasses RLS: only in `src/lib/supabase/admin.ts`, used by cron and agents.

## Freelancer.com

Status: tested 2026-12-23 (free, without a token)

- **Endpoint** `GET https://www.freelancer.com/api/projects/0.1/projects/active/?query=<q>&limit=<n>&full_description=true&job_details=true`
  Header `freelancer-oauth-v1: <token>` (search may work without it; the token raises limits).
- **Fields** `status`, `result.projects[]`: `id`, `title`, `preview_description`, `description`,
  `seo_url`, `time_submitted` (Unix seconds), `budget.minimum`, `budget.maximum`,
  `currency.code`, `type` (fixed/hourly), `bid_stats.bid_count`, `jobs[].name`.
- **Your result** 2026-12-23: 200 in 0.3 s **without** `FREELANCER_OAUTH_TOKEN`, so a token is
  optional for search. `query=chatbot automation&limit=5` returned 5 of `total_count` 132.
  `status: "success"`; `result` has `projects`, `users` (null unless asked for),
  `selected_bids`, `total_count`. Each project has ~90 fields; the ones listed above were all
  present. Also seen:
  - `status: "active"`, `frontend_project_status: "open"`, `deleted` and `nonpublic` booleans.
  - `time_submitted` is a number (Unix seconds), as expected.
  - `budget` = `{ minimum, maximum, name, project_type, currency_id }`; name/project_type/currency_id were null.
  - `currency` = `{ id, code, sign, name, exchange_rate, country, ... }`. All 5 results were in
    INR (the posters' currency), not USD.
  - `type` was `fixed` for 4 and `hourly` for 1. For hourly projects `budget` is the **hourly
    rate**, and `hourly_project_info` = `{ commitment: { hours, interval }, duration_enum }`.
  - `seo_url` looks like `<category>/<slug>`.
  - `preview_description` is cut to 100 characters; `description` (1–10 KB) needs `full_description=true`.
  - `jobs[]` items have `id, name, category, seo_url, ...`; `bid_stats` has `bid_count, bid_avg, ...`.
- **Rules learned**
  - Search works without a token; keep the token optional in `env.ts` (it only raises limits).
  - Link = `https://www.freelancer.com/projects/<seo_url>`.
  - Keep currency as given; never convert.
  - Skip projects older than the sweep window; dedupe by `id`.
  - Save `type`. For `hourly` projects the budget is per hour: do not compare it with the
    minimum deal size as if it were a project total (Can-pay uses the "any stated budget" points).
  - Keyword search is loose: results match words in long descriptions, so Claude's
    `matches_offer` classification is what filters them, not the query.
  - Skip `deleted` or `nonpublic` projects and any whose `frontend_project_status` is not `open`.

## Hunter

Status: not yet tested

- **Endpoints** `GET https://api.hunter.io/v2/domain-search?domain=<d>&limit=10&api_key=...`;
  `GET /v2/email-finder?domain=<d>&first_name=<f>&last_name=<l>&api_key=...`;
  `GET /v2/account?api_key=...` (free).
- **Fields** domain search `data.emails[]`: `value`, `type` (personal/generic), `confidence`,
  `first_name`, `last_name`, `position`, `seniority`, `department`, `sources[].uri`,
  `verification.status`; finder `data.email`, `data.score`, `data.position`, `data.sources[]`.
  Account `data.requests.searches.used/available`, `data.requests.verifications.used/available`.
- **Your result** _(…)_
- **Rules learned**
  - Prefer personal emails of owner/founder/director/manager/partner.
  - Finder results need `score >= 80`.
  - Generic emails only as fallback, flagged `is_generic`.
  - Save `sources[].uri` as proof for the contact.

## ZeroBounce

Status: not yet tested

- **Endpoints** `GET https://api.zerobounce.net/v2/validate?api_key=...&email=<e>&ip_address=`;
  `GET /v2/getcredits?api_key=...` (free; `Credits` = `-1` means the key is wrong).
- **Fields** `status` (valid, invalid, catch-all, unknown, spamtrap, abuse, do_not_mail),
  `sub_status`, `free_email`, `mx_found`, `domain_age_days`.
- **Your result** _(…)_
- **Rules learned**
  - Only `valid` counts as reachable (full points). `catch-all` = half points.
  - `unknown` → one retry after 24 hours.
  - invalid / spamtrap / abuse / do_not_mail → never stored as a contact email.
  - Do not validate emails Hunter already marks invalid.

## Google PageSpeed Insights

Status: not yet tested

- **Endpoint** `GET https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=<u>&strategy=mobile&category=performance&key=...`
- **Fields** `lighthouseResult.categories.performance.score` (0 to 1),
  `lighthouseResult.audits["largest-contentful-paint"].displayValue`, `id` (final URL).
- **Your result** _(… time is usually 10 to 30 s)_
- **Rules learned**
  - Timeout 60 s, one try. Failure → `null`, not 0.
  - Proof link: `https://pagespeed.web.dev/analysis?url=<encoded url>`.

## Telegram Bot API

Status: not yet tested

- **Endpoints** `GET https://api.telegram.org/bot<token>/getMe`; `POST .../sendMessage` (`chat_id`, `text`, `parse_mode=HTML`).
- **Rules learned**
  - Max 4096 characters per message; escape `<`, `>`, `&` in HTML mode.
  - The owner must message the bot first; get `chat_id` from `getUpdates`.

## Resend

Status: not yet tested

- **Endpoint** `POST https://api.resend.com/emails` with `from`, `to[]`, `subject`, `html`.
  `GET /domains` needs a full-access key (a sending-only key gets 401, which is fine).
- **Rules learned**
  - `from` must use a verified domain. `onboarding@resend.dev` only sends to your own account email.
  - Only used for the owner's daily digest, never to leads.

## Twilio WhatsApp

Status: not yet tested

- **Endpoints** `POST https://api.twilio.com/2010-04-01/Accounts/<SID>/Messages.json`
  form fields `From=whatsapp:+...`, `To=whatsapp:+...`, `Body` (basic auth SID:token);
  `GET .../Balance.json` (free).
- **Rules learned**
  - Sandbox: the owner's phone must send the join code to the sandbox number first.
  - Outside the 24-hour window, only approved templates (`ContentSid`) can be sent.
  - Only used to alert the owner about A-tier leads, never to message leads.

---

## Test log

| Date | Mode | Tools | Result | Notes |
|------|------|-------|--------|-------|
| 2026-12-23 | free | all | 3 OK, 0 FAIL, 9 SKIP | Only Supabase keys set; Freelancer ran without a token. Other tools skipped: keys missing. |
