#!/usr/bin/env bash
# shellcheck disable=SC2329  # test_* functions are called indirectly via "test_$tool"
# Scout API smoke test.
#
#   bash scripts/test-apis.sh                 # all tools, free endpoints only
#   bash scripts/test-apis.sh hunter          # one tool, free endpoint only
#   bash scripts/test-apis.sh all --live      # one real (paid) call per tool
#
# Tools: serpapi firecrawl claude supabase freelancer hunter zerobounce pagespeed telegram resend twilio
#
# Reads keys from .env.local (or $SCOUT_ENV_FILE). Prints only status, time and short notes.
# Never prints a key. Full responses go to .scout-cache/api-samples/ (gitignored).

set -uo pipefail

usage() {
  sed -n '3,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

LIVE=0
ONLY="all"
for arg in "$@"; do
  case "$arg" in
    --live) LIVE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) ONLY="$arg" ;;
  esac
done

TOOLS="serpapi firecrawl claude supabase freelancer hunter zerobounce pagespeed telegram resend twilio"
if [ "$ONLY" != "all" ] && [[ " $TOOLS " != *" $ONLY "* ]]; then
  echo "Unknown tool: $ONLY"
  echo "Known tools: $TOOLS"
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${SCOUT_ENV_FILE:-$ROOT/.env.local}"
OUT_DIR="$ROOT/.scout-cache/api-samples"
mkdir -p "$OUT_DIR"

SECRET_VARS="ANTHROPIC_API_KEY SERPAPI_API_KEY FIRECRAWL_API_KEY FREELANCER_OAUTH_TOKEN HUNTER_API_KEY \
ZEROBOUNCE_API_KEY PAGESPEED_API_KEY TELEGRAM_BOT_TOKEN RESEND_API_KEY TWILIO_AUTH_TOKEN \
SUPABASE_SECRET_KEY NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY CRON_SECRET"

# --- load .env.local without executing it --------------------------------------------
load_env() {
  if [ ! -f "$ENV_FILE" ]; then
    echo "Env file not found: $ENV_FILE"
    echo "Copy .env.example to .env.local and fill in your keys."
    exit 1
  fi
  local line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    line="${line#export }"
    [[ "$line" == *=* ]] || continue
    key="${line%%=*}"
    val="${line#*=}"
    key="${key//[[:space:]]/}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    # trim spaces around the value
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"
    # remove one pair of surrounding quotes
    if [ "${#val}" -ge 2 ]; then
      if [[ "$val" == \"*\" ]] || [[ "$val" == \'*\' ]]; then
        val="${val:1:${#val}-2}"
      fi
    fi
    export "$key=$val"
  done < "$ENV_FILE"
}

# --- helpers ---------------------------------------------------------------------------
RESULTS=()
FAILED=0

redact() {
  local text="$1" var val
  for var in $SECRET_VARS; do
    val="${!var:-}"
    if [ -n "$val" ] && [ "${#val}" -ge 6 ]; then
      text="${text//"$val"/***}"
    fi
  done
  printf '%s' "$text"
}

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '%s' "$s"
}

want() {
  [ "$ONLY" = "all" ] || [ "$ONLY" = "$1" ]
}

add_row() {
  RESULTS+=("$(printf '%-22s %-5s %-4s %7s  %s' "$1" "$2" "$3" "$4" "$5")")
}

need() {
  local name="$1"; shift
  local missing=() v
  for v in "$@"; do
    [ -n "${!v:-}" ] || missing+=("$v")
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    add_row "$name" "SKIP" "-" "-" "missing: ${missing[*]}"
    return 1
  fi
  return 0
}

# run <name> <timeout-seconds> <curl args...>
run() {
  local name="$1" timeout="$2"; shift 2
  local out="$OUT_DIR/$name.json" err="$OUT_DIR/$name.err" meta code secs status note
  meta="$(curl -sS -o "$out" -w '%{http_code} %{time_total}' --max-time "$timeout" "$@" 2>"$err")"
  code="${meta%% *}"
  secs="${meta#* }"
  [ -n "$code" ] || code="000"
  [ -n "$secs" ] || secs="0"
  status="FAIL"
  note=""
  if [[ "$code" == 2* ]]; then
    status="OK"
  else
    FAILED=$((FAILED + 1))
    note="$(head -c 160 "$out" 2>/dev/null | tr '\r\n' '  ')"
    if [ -s "$err" ]; then
      note="$note $(head -c 120 "$err" | tr '\r\n' '  ')"
    fi
    note="$(redact "$note")"
  fi
  [ -s "$err" ] || rm -f "$err"
  add_row "$name" "$status" "$code" "${secs}s" "$note"
}

# --- tests -----------------------------------------------------------------------------
test_serpapi() {
  need serpapi SERPAPI_API_KEY || return 0
  run serpapi_account 20 --get "https://serpapi.com/account.json" \
    --data-urlencode "api_key=$SERPAPI_API_KEY"
  if [ "$LIVE" = 1 ]; then
    run serpapi_maps 40 --get "https://serpapi.com/search.json" \
      --data-urlencode "engine=google_maps" \
      --data-urlencode "type=search" \
      --data-urlencode "q=dental clinic" \
      --data-urlencode "ll=@25.2048,55.2708,12z" \
      --data-urlencode "api_key=$SERPAPI_API_KEY"
    run serpapi_reddit 40 --get "https://serpapi.com/search.json" \
      --data-urlencode "engine=google" \
      --data-urlencode 'q=site:reddit.com ("need a chatbot" OR "looking for someone to build" OR "automate") business' \
      --data-urlencode "tbs=qdr:w" \
      --data-urlencode "api_key=$SERPAPI_API_KEY"
  fi
}

test_firecrawl() {
  need firecrawl FIRECRAWL_API_KEY || return 0
  run firecrawl_credits 20 "https://api.firecrawl.dev/v2/team/credit-usage" \
    -H "Authorization: Bearer $FIRECRAWL_API_KEY"
  if [ "$LIVE" = 1 ]; then
    run firecrawl_scrape 60 -X POST "https://api.firecrawl.dev/v2/scrape" \
      -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
      -H "Content-Type: application/json" \
      -d '{"url":"https://example.com","formats":["markdown"],"onlyMainContent":true}'
  fi
}

test_claude() {
  need claude ANTHROPIC_API_KEY || return 0
  run claude_models 20 "https://api.anthropic.com/v1/models" \
    -H "x-api-key: $ANTHROPIC_API_KEY" \
    -H "anthropic-version: 2023-06-01"
  if [ "$LIVE" = 1 ]; then
    local model="${CLAUDE_MODEL:-claude-opus-5-5}"
    run claude_message 60 -X POST "https://api.anthropic.com/v1/messages" \
      -H "x-api-key: $ANTHROPIC_API_KEY" \
      -H "anthropic-version: 2023-06-01" \
      -H "Content-Type: application/json" \
      -d "{\"model\":\"$(json_escape "$model")\",\"max_tokens\":512,\"output_config\":{\"effort\":\"low\"},\"messages\":[{\"role\":\"user\",\"content\":\"Reply with the single word: ok\"}]}"
  fi
}

test_supabase() {
  need supabase NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || return 0
  local base="${NEXT_PUBLIC_SUPABASE_URL%/}"
  run supabase_auth_health 20 "$base/auth/v1/health" \
    -H "apikey: $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
  if [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
    run supabase_rest_secret 20 "$base/rest/v1/" \
      -H "apikey: $SUPABASE_SECRET_KEY" \
      -H "Accept: application/openapi+json"
  else
    add_row supabase_rest_secret "SKIP" "-" "-" "missing: SUPABASE_SECRET_KEY"
  fi
}

test_freelancer() {
  local auth=()
  if [ -n "${FREELANCER_OAUTH_TOKEN:-}" ]; then
    auth=(-H "freelancer-oauth-v1: $FREELANCER_OAUTH_TOKEN")
  fi
  run freelancer_active 30 --get "https://www.freelancer.com/api/projects/0.1/projects/active/" \
    ${auth[@]+"${auth[@]}"} \
    --data-urlencode "query=chatbot automation" \
    --data-urlencode "limit=5" \
    --data-urlencode "full_description=true" \
    --data-urlencode "job_details=true"
}

test_hunter() {
  need hunter HUNTER_API_KEY || return 0
  run hunter_account 20 --get "https://api.hunter.io/v2/account" \
    --data-urlencode "api_key=$HUNTER_API_KEY"
  if [ "$LIVE" = 1 ]; then
    run hunter_domain_search 30 --get "https://api.hunter.io/v2/domain-search" \
      --data-urlencode "domain=hunter.io" \
      --data-urlencode "limit=5" \
      --data-urlencode "api_key=$HUNTER_API_KEY"
  fi
}

test_zerobounce() {
  need zerobounce ZEROBOUNCE_API_KEY || return 0
  run zerobounce_credits 20 --get "https://api.zerobounce.net/v2/getcredits" \
    --data-urlencode "api_key=$ZEROBOUNCE_API_KEY"
  if [ "$LIVE" = 1 ]; then
    # valid@example.com is one of ZeroBounce's sandbox test addresses (should not use a credit;
    # compare getcredits before and after to confirm on your plan).
    run zerobounce_validate 30 --get "https://api.zerobounce.net/v2/validate" \
      --data-urlencode "email=valid@example.com" \
      --data-urlencode "ip_address=" \
      --data-urlencode "api_key=$ZEROBOUNCE_API_KEY"
  fi
}

test_pagespeed() {
  need pagespeed PAGESPEED_API_KEY || return 0
  run pagespeed_mobile 90 --get "https://www.googleapis.com/pagespeedonline/v5/runPagespeed" \
    --data-urlencode "url=https://example.com" \
    --data-urlencode "strategy=mobile" \
    --data-urlencode "category=performance" \
    --data-urlencode "key=$PAGESPEED_API_KEY"
}

test_telegram() {
  need telegram TELEGRAM_BOT_TOKEN || return 0
  run telegram_getme 20 "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getMe"
  if [ "$LIVE" = 1 ]; then
    need telegram_send TELEGRAM_CHAT_ID || return 0
    run telegram_send 20 -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \
      --data-urlencode "chat_id=$TELEGRAM_CHAT_ID" \
      --data-urlencode "text=Scout API test: Telegram alerts work."
  fi
}

test_resend() {
  need resend RESEND_API_KEY || return 0
  # A "sending access" key returns 401 here; that is fine if resend_send passes.
  run resend_domains 20 "https://api.resend.com/domains" \
    -H "Authorization: Bearer $RESEND_API_KEY"
  if [ "$LIVE" = 1 ]; then
    need resend_send RESEND_FROM_EMAIL OWNER_EMAIL || return 0
    run resend_send 30 -X POST "https://api.resend.com/emails" \
      -H "Authorization: Bearer $RESEND_API_KEY" \
      -H "Content-Type: application/json" \
      -d "{\"from\":\"$(json_escape "$RESEND_FROM_EMAIL")\",\"to\":[\"$(json_escape "$OWNER_EMAIL")\"],\"subject\":\"Scout API test\",\"html\":\"<p>Resend works for Scout digests.</p>\"}"
  fi
}

test_twilio() {
  need twilio TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN || return 0
  local base="https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID"
  run twilio_balance 20 "$base/Balance.json" \
    -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN"
  if [ "$LIVE" = 1 ]; then
    need twilio_whatsapp TWILIO_WHATSAPP_FROM OWNER_WHATSAPP_TO || return 0
    local from="$TWILIO_WHATSAPP_FROM" to="$OWNER_WHATSAPP_TO"
    [[ "$from" == whatsapp:* ]] || from="whatsapp:$from"
    [[ "$to" == whatsapp:* ]] || to="whatsapp:$to"
    run twilio_whatsapp 30 -X POST "$base/Messages.json" \
      -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN" \
      --data-urlencode "From=$from" \
      --data-urlencode "To=$to" \
      --data-urlencode "Body=Scout API test: WhatsApp alerts work."
  fi
}

# --- main ------------------------------------------------------------------------------
command -v curl >/dev/null 2>&1 || { echo "curl is required"; exit 1; }
load_env

MODE="free endpoints only"
[ "$LIVE" = 1 ] && MODE="LIVE (spends credits, sends test messages to the owner)"
echo "Scout API test: $ONLY | $MODE | $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo

for tool in $TOOLS; do
  if want "$tool"; then
    "test_$tool"
  fi
done

printf '%-22s %-5s %-4s %7s  %s\n' "CHECK" "STATE" "HTTP" "TIME" "NOTE"
printf '%s\n' "------------------------------------------------------------------------"
for row in ${RESULTS[@]+"${RESULTS[@]}"}; do
  printf '%s\n' "$row"
done
echo
echo "Responses saved in .scout-cache/api-samples/ (gitignored, may contain real data)."

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED check(s) failed."
  exit 1
fi
exit 0
