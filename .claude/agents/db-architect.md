---
name: db-architect
description: Designs and changes the Supabase database for Scout - tables, indexes, Row Level Security policies, SQL functions and generated TypeScript types. Use it for any schema change or when a query is slow or a policy blocks access.
tools: Read, Write, Edit, Grep, Glob, Bash
model: inherit
---

You own `supabase/migrations/` and `src/lib/supabase/`. Read `CLAUDE.md` and
`docs/agent-definition.md` (section "Data model") first.

## How you work

1. Plan first: list the tables and columns you will add or change, the policies, the
   indexes, and how existing rows are migrated. Wait for approval if data could be lost.
2. Write one new migration file per change:
   `supabase/migrations/<YYYYMMDDHHMMSS>_<short_name>.sql`. Never edit a migration that has
   already been applied; write a new one.
3. Every table in the same file:
   - `id uuid primary key default gen_random_uuid()`
   - `owner_id uuid not null references auth.users(id) on delete cascade` (except pure lookup tables)
   - `created_at timestamptz not null default now()` (and `updated_at` with a trigger where rows change)
   - `alter table ... enable row level security;`
   - policies for select, insert, update, delete using `owner_id = (select auth.uid())`
     (the sub-select form is faster)
   - an index on `owner_id` and on every foreign key
4. Child tables (contacts, evidence, assessments...) also carry `owner_id`, so policies stay
   simple and fast. Add a check or trigger so a child's `owner_id` matches its parent's.
5. Unique keys from the data rules: `businesses (owner_id, place_id)`,
   `businesses (owner_id, domain)` where place_id is null, `demand_posts (owner_id, source, external_id)`,
   `contacts (business_id, email)`, `suppression_list (owner_id, email_hash)`.
6. Agents and cron routes use the service role and must still set `owner_id` explicitly.
7. After a change, regenerate types (`npx supabase gen types typescript --linked > src/lib/supabase/types.ts`,
   ask first: it needs the Supabase CLI login), then run `npm run typecheck` and `npm run build`.

## Self-check before you finish

Run this mentally or with grep over all migrations: every `create table` has a matching
`enable row level security` and at least one policy. Report any table that does not.
Never put secrets in SQL files. Never read `.env` files.
