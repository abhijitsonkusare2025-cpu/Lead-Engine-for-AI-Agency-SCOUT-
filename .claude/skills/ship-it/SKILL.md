---
name: ship-it
description: Run Scout's full release checklist - lint, types, build, RLS and secrets audit, code review, e2e in mock mode - then commit, and push only after the user confirms.
argument-hint: [commit message]
disable-model-invocation: true
---

# /ship-it $ARGUMENTS

Stop at the first failing gate, fix it (or report it), and run that gate again before moving on.

## Gates

1. **State**: `git status` and `git diff --stat`. If on `main`, create a branch
   `feat/<short-name>` first. List any untracked file that looks like a secret or a local
   cache (`.env*` other than `.env.example`, `.scout-cache/`, `*.pem`) and make sure
   `.gitignore` covers it (read `.gitignore`; commands that name env files are blocked by the
   protect-files hook, which is expected). Never stage it.
2. **Quality**: `npm run lint`, `npm run typecheck`, `npm run build`.
3. **RLS audit**: for every `create table` in `supabase/migrations/*.sql`, confirm an
   `enable row level security` and at least one `create policy` for that table. Print a
   table: table | RLS | policies. Any missing = stop.
4. **Secrets audit** (grep the staged diff and `src/`):
   - patterns: `sk-ant-`, `sk_live`, `re_[A-Za-z0-9]{10,}`, `AC[a-f0-9]{32}`, `bot[0-9]+:`,
     `api_key=`, `eyJhbGci` (JWTs), `SUPABASE_SECRET_KEY` / `SERVICE_ROLE` used outside
     `src/lib/env.ts` and `src/lib/supabase/admin.ts`
   - `"use client"` files that import from `@/lib/tools`, `@/lib/env` or `@/lib/supabase/admin`
   - any `NEXT_PUBLIC_` variable other than the Supabase URL and publishable key
5. **Review**: run the `code-reviewer` subagent on the diff. Any BLOCKER = stop and fix.
6. **E2E**: run the `e2e-tester` subagent (mock mode), or at least `npm run test:e2e`.
7. **Commit**: stage only the intended files by name, commit with `$ARGUMENTS` or a clear
   message you write (what and why).
8. **Push**: show the branch and the commit list, then ask: "Push this branch to origin?"
   Push only after a yes. Never force-push. Never push to `main` directly.
9. **Summary**: gates passed, commit hash, anything skipped and why, and the deploy steps if
   this is a release (Vercel env vars to add, migrations to apply with `supabase db push`).
