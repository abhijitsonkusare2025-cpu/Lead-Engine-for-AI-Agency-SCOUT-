---
name: add-mission
description: Create a mission preset for Scout from a plain description such as "dental clinics in Dubai and Abu Dhabi for a WhatsApp booking bot" - search queries, Fit/Need/Can-pay/Reachable signals, budgets - then dry-run it in mock mode. Use when the user says /add-mission or wants Scout to target a new niche or country.
argument-hint: <industry> in <cities/countries> [for <offer>]
---

# /add-mission $ARGUMENTS

A mission preset tells all four agents what to look for. Presets live in
`src/agents/missions/<slug>.ts` and are validated by `MissionPresetSchema` in
`src/agents/missions/schema.ts` (create the schema the first time, from the shape below).

## Steps

1. **Understand** `$ARGUMENTS`: industry, places, the offer. If the offer is missing, use
   the default offer from the user's settings, or ask one question.
2. **Draft the preset** (show it, then write it):

```ts
{
  slug: "dental-clinics-uae",
  industry: "Dental clinics",
  offer: "WhatsApp booking assistant and missed-call text back",
  locations: [{ country: "AE", city: "Dubai", ll: "@25.2048,55.2708,12z" }],
  prospect: {
    mapsQueries: ["dental clinic", "dentist", "orthodontist"],   // SerpAPI google_maps
    excludeTypes: ["Dental supply store"],
    maxPlacesPerQuery: 60
  },
  demandWatch: {
    freelancerQueries: ["whatsapp bot clinic", "appointment chatbot"],
    redditQueries: ["site:reddit.com dentist \"booking\" chatbot OR automation"],
  },
  signals: {
    fit:       [{ id: "industry_match", points: 10 }, { id: "location_match", points: 5 },
                { id: "size_reviews_50", points: 5 }, { id: "has_website", points: 5 }],
    need:      [{ id: "no_chat_widget", points: 8 }, { id: "no_online_booking", points: 6 },
                { id: "pagespeed_mobile_below_50", points: 6 }, { id: "reviews_mention_phone_or_wait", points: 5 }],
    canPay:    [{ id: "reviews_100_plus", points: 8 }, { id: "premium_services_listed", points: 7 },
                { id: "multiple_locations", points: 5 }, { id: "hiring_page", points: 5 }],
    reachable: [{ id: "valid_decision_maker_email", points: 15 }, { id: "phone_e164", points: 5 },
                { id: "contact_page", points: 5 }]
  },
  budgets: { serpapi: 30, firecrawlPages: 200, hunter: 25, zerobounce: 50, claudeUsd: 2 }
}
```

   Each check must total 25 points. Every signal id must exist in
   `src/lib/scoring/signals.ts`; if one does not, add it there with how its proof URL is found.
3. **Add fixtures** for mock mode if this niche needs new ones (`tests/fixtures/serpapi/maps-<slug>.json`)
   with fake businesses.
4. **Dry-run** in mock mode: create the mission through the app's own code path (not by
   writing SQL by hand) and run all four agents once with `SCOUT_MOCK_APIS=true`. Show: places
   found, contacts found, score per lead, and confirm every point has a proof link.
5. **Estimate a live run**: credits per tool from the budgets and `docs/api-tests.md`. Do
   not start a live run; tell the user how to start it from the Missions page.
6. Run `npm run typecheck` and `npm run build`.
