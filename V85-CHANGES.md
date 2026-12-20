# v85: AI assistant (FieldIn Assistant)

## What a player gets
A chat button ("Ask") on every app page.
- **Best-slot planner**: "badminton in Mansarovar tomorrow 7pm under 800 for 10 players" returns the best slot with reasons (flash/off-peak discount, turf quality, indoor vs outdoor), other free times as one-tap buttons, and the cost per person. Tapping a time opens the booking page with that date and hour already selected.
- **Weather aware**: for today it checks the rain chance and pushes outdoor venues down (and indoor up) when rain is likely.
- **Understands English, Hindi and Hinglish**: "kal shaam football khelna hai", "कल रात क्रिकेट", weekdays, "weekend", "7 baje", budgets and group sizes.
- **Personal**: logged-in players who name no sport get their favourite sport; the assistant can see their next confirmed bookings.
- **Finds players**: lists open squads that need players. Answers FAQs (refunds, discounts, split pay, trust score, Crack the Grid).
- Voice input (browser speech recognition, Hindi or English), chat remembered for the browser session, follow-up buttons, page-aware starter suggestions.
- **Writing helpers in the forms**: "Write description with AI" (owner listing form) and "Suggest a title with AI" (squad form). Both work with or without an API key.

## Two modes, no manual work
- **Without ANTHROPIC_API_KEY**: the planner above runs on its own (rule-based understanding + real ranking). Fully working.
- **With the key**: a Claude model chats naturally and calls the same read-only tools (plan_game, search_venues, get_slots, open_squads, my_context, weather_now).

## Safety
- Read-only. It cannot book, pay, cancel or message. It may only quote what the tools return, and tool output and user text are treated as data (prompt-injection rule).
- API key only on the server. Prompts and answers are never logged. Text is rendered with textContent.
- Cost control: per-person limit (AI_USER_LIMIT per 10 min, lower for visitors), hard daily cap (AI_DAILY_CALL_LIMIT), 600-character messages, max 5 tool steps, 25 s timeout. If the model is down or capped, the planner answers instead.

## Files
Backend: domain/aiPlanner.ts (parser + ranking), services/aiService.ts, providers/ai.ts, routes/ai.ts, rateLimit.ts (aiLimiter), env.ts, tests/ai.test.ts (12 tests).
Frontend: js/ai-assistant.js (lazy), ai.css, pages-booking.js (deep link + owner button), pages-social.js (squad button), main.js, index.html, scripts/build-dist.mjs. dist/ and backend/dist are rebuilt.

## Turn on the language model (optional)
Add ANTHROPIC_API_KEY in Render > Environment (see .env.example) and redeploy. Default model claude-haiku-5-5; set AI_MODEL=claude-sonnet-5-5 for smarter chat.

## Checked
Typecheck and production build pass; 51 tests pass (12 new AI tests, plus the emoji, CSP and pointer guards). Not run here: the database-backed tests and a real browser (no database or browser in my sandbox). Run `npm test` once, and tap the Ask button once.

# v85b: AI Planner page, plan-my-week, home AI search, owner insights

## Players
- **/assistant (AI Planner page)**: a full page with two tabs. "Plan a game" takes plain language (English, Hindi, Hinglish or voice) and shows the best live slot with reasons, cost per person and one-tap booking times. Opens pre-filled from the home page (`/assistant?q=...`).
- **Plan my week** (`/assistant?tab=week`): checks every free slot for the next 7 days (weather-aware for today), marks the cheapest days, picks the best N days to play (you choose 1 to 5) and gives the total and the per-person cost.
- **Home page AI bar**: one search box above the sport search, with example chips and a "Plan my week" shortcut.
- "AI Planner" is in the header More menu. The floating Ask button hides itself on the planner page and links to it.

## Venue owners
- **AI insights** panel at the bottom of the dashboard: a weekday-by-hour heat map of the last 4 weeks, average fill, 4-week revenue, and plain-language actions (empty weekday evenings, hours that are always full, quietest day, revenue trend). Money figures are labelled estimates. "Write my briefing" adds a short written summary (uses the language model if a key is set, otherwise a template).

## How it stays honest and cheap
- All numbers come from SQL on your own bookings and slots. The model, if on, only words them.
- Plan-my-week and owner insights work with no API key. They use the same per-person rate limit as chat; only "Write my briefing" can spend a model call.
- Read-only. Nothing books, pays or messages.

## Files
Backend: domain/aiOwner.ts (pure), services/aiInsightsService.ts, services/aiService.ts (planWeek, narrateInsights), routes/ai.ts (POST /ai/plan-week, GET /ai/owner-insights/:venueId), utils/spaRoutes.ts (/assistant), tests/aiOwner.test.ts, tests/ai.test.ts (+3).
Frontend: js/pages-assistant.js, js/pages-insights.js (both loaded on demand), main.js, pages-booking.js, pages-dashboard.js, ai.css.

## Checked
Typecheck and full production build pass. 60 checks pass without a database: 15 + 5 AI tests, the emoji, CSP and pointer guards, and a temporary DOM test that rendered the planner page, the week plan and the owner heat map (it found and I fixed a variable named `history` that would have broken the tab switch). Not run here: the database-backed tests, the owner-insights SQL against real Postgres, and a real browser. Run `npm test`, open /assistant, and open /dashboard as an owner once.

## Groq support (v85c)
Set `GROQ_API_KEY` in Render > Environment (free key at console.groq.com) instead of `ANTHROPIC_API_KEY`. Default model `llama-3.3-70b-versatile` (change with `GROQ_MODEL`). If both keys are set, Anthropic is used unless `AI_PROVIDER=groq`. Same tools, limits and fallback as before; the key stays on the server.
