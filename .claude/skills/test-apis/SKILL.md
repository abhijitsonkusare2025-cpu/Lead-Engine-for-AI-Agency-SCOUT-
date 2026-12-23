---
name: test-apis
description: Smoke-test Scout's external APIs with the user's real keys, then record what each API really returned (status, speed, quota, response shape, surprises) in docs/api-tests.md and the data rules in CLAUDE.md. Use for /test-apis, after adding a key, or when an integration starts failing.
argument-hint: [all | tool-name] [--live]
---

# /test-apis $ARGUMENTS

`scripts/test-apis.sh` does the calls. It loads `.env.local` itself and prints only status
codes, timings and short notes, never keys. You must not read `.env.local`.

## Steps

1. **Explain the cost** before you run anything:
   - default mode uses free endpoints only (account, quota, health, `getMe`...)
   - `--live` makes one real call per tool: about 1 SerpAPI search, 1 Firecrawl page,
     1 Hunter search, 1 ZeroBounce credit (0 if it uses their test address), a few Claude
     tokens, plus one real Telegram message, one Resend email and one WhatsApp message to
     the owner's own accounts.
   Ask before using `--live`.
2. **Run** `bash scripts/test-apis.sh $ARGUMENTS`. (The permission prompt is expected: it
   spends credits.)
3. **Read** the summary table and the saved responses in `.scout-cache/api-samples/`
   (gitignored; they contain real data, so never copy real names or emails into tracked files).
4. **Update `docs/api-tests.md`** for each tool tested: date, mode, HTTP status, time, quota
   left, the response fields Scout uses (with types, and which can be missing), errors seen,
   and "Rules learned". Replace any "not yet tested" marker.
5. **Update the data rules** in `CLAUDE.md` (between `DATA-RULES:START` and `DATA-RULES:END`)
   when a test shows a rule is wrong or missing. Show the diff of that section to the user.
6. If a response shape changed, update the zod schema in `src/lib/tools/<tool>.ts` and the
   fixture in `tests/fixtures/<tool>/` (with fake personal data), then run `npm run build`.
7. **Report** a short table: tool | ok/fail | quota left | action needed. For a failure, say
   the likely cause (missing key, wrong plan, domain not verified, sandbox not joined) and
   what the user must do. Never ask the user to paste a key into the chat.
