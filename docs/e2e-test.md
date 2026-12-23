# Scout end-to-end test

Proves that one user can create a mission, run all four agents and see scored leads with a
proof link for every point, without spending any API credit.

## Setup

- External APIs: **mock mode** (`SCOUT_MOCK_APIS=true`). Every tool returns fixtures from
  `tests/fixtures/`. Supabase is real: use a **separate dev project**, not production.
- Test user: create it once in Supabase Auth; put its login in `E2E_USER_EMAIL` and
  `E2E_USER_PASSWORD` in `.env.local` (you do this, not Claude).
- Cron: in mock mode, `POST /api/cron/tick` with `Authorization: Bearer $CRON_SECRET` runs
  steps. The test calls it until the run is done (max 20 calls) so it does not wait for Vercel Cron.
- Run: `npm run test:e2e` (starts `npm run dev:mock` through Playwright's `webServer`).
- Interactive: ask the `e2e-tester` agent; it walks the same journeys with the Playwright MCP.

## Fixtures the journeys expect

| Fixture | Contents |
|---------|----------|
| `tests/fixtures/serpapi/maps-dental-dubai.json` | 3 clinics: **Smile Dental Test** (website, 180 reviews), **Pearl Clinic Test** (website, 40 reviews), **No Site Dental Test** (no website) |
| `tests/fixtures/firecrawl/*.json` | home/about/contact pages; Smile has no chat widget and lists "implants" |
| `tests/fixtures/hunter/domain-search-smile.json` | `owner@smile-dental.test`, position "Owner", confidence 95 |
| `tests/fixtures/zerobounce/validate-valid.json` | `status: "valid"` |
| `tests/fixtures/pagespeed/smile-mobile.json` | score 0.38 |
| `tests/fixtures/freelancer/active-chatbot.json` | 1 project "WhatsApp bot for my clinic", budget 500–1500 USD |
| `tests/fixtures/claude/*.json` | classification, extraction and summary outputs matching the zod schemas |

## Journeys

| # | Journey | Steps | Expected |
|---|---------|-------|----------|
| J1 | Sign in | open `/login`, fill email + password, submit | lands on `/missions`; `nav-user` shows the email |
| J2 | Create mission | click `mission-new`; fill name "E2E Dental Dubai", offer, industry "Dental clinics", country AE, city Dubai; save | `mission-row` with that name; status "Ready" |
| J3 | Run mission | open the mission; click `mission-run`; call the tick endpoint until `run-status` = "Done" | `run-status` = Done; `agent-progress-prospect`, `-enrich`, `-assess` each show 3 / 3 |
| J4 | Leads and scores | open `/leads?mission=<id>` | 3 `lead-row`s; Smile Dental Test is tier **A**; No Site Dental Test has Reachable < 10 |
| J5 | Proof for every point | open Smile Dental Test | `score-fit`, `score-need`, `score-can-pay`, `score-reachable` sum to `score-total`; every `evidence-item` with points > 0 has an `evidence-link` with an `http(s)` href |
| J6 | Contact | same page | `contact-email` = owner@smile-dental.test; `contact-email-status` = "valid"; `contact-source-link` present |
| J7 | Demand Watch | open `/demand`; click `demand-refresh` | 1 `demand-row` "WhatsApp bot for my clinic", `demand-match` ≥ 0.8, `demand-link` points to freelancer.com |
| J8 | Alerts (mock) | open `/settings`; click `alert-test-telegram` | toast `alert-test-result` "Sent (mock)"; a row in notifications |
| J9 | RLS | sign out; call `GET /api/leads` with no session | 401; the leads page redirects to `/login` |
| J10 | Budget stop | set the mission's SerpAPI budget to 0, run again | `run-status` = "Budget used"; no new businesses |

## data-testid names

`nav-user`, `mission-new`, `mission-form-name`, `mission-form-offer`, `mission-form-industry`,
`mission-form-country`, `mission-form-city`, `mission-form-save`, `mission-row`, `mission-run`,
`run-status`, `agent-progress-prospect`, `agent-progress-enrich`, `agent-progress-assess`,
`lead-row`, `lead-tier`, `lead-total`, `score-fit`, `score-need`, `score-can-pay`,
`score-reachable`, `score-total`, `evidence-item`, `evidence-points`, `evidence-link`,
`contact-email`, `contact-email-status`, `contact-source-link`, `demand-refresh`, `demand-row`,
`demand-match`, `demand-link`, `alert-test-telegram`, `alert-test-result`, `budget-serpapi`.

## Pass criteria

All 10 journeys pass in `npm run test:e2e`, no console errors, and `api_usage` shows only
rows with `status = 'mock'` for the test run.
