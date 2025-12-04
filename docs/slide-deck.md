# Slide Deck Outline (3–5 slides)

## 1) Problem
- Students browsing the web need guided help without context switching.
- Free usage must be controlled to manage cost.

## 2) Solution
- Chrome side-panel “Socratic Coach”: highlight → right-click → “Solve with Socratic Coach.”
- Modes: Hint / Explain / Solve; free tier (5/day) with paywall; Pro unlocks unlimited via license.

## 3) Demo (screenshots)
- Mode toggle + conversation flow with copy buttons.
- Paywall bar for free users; Upgrade modal with Gumroad link and license activation.
- Pro badge showing access-until date or lifetime.

## 4) Metrics
- `ai_logs`: user_id, mode, latency_ms, success.
- UI session stats (request count, last latency).
- PostHog events: request start/finish/error, paywall_shown, license_activated.

## 5) Next Steps
- Add login for cross-device license persistence.
- Stream responses to reduce perceived latency.
- Build a lightweight analytics dashboard.
- Further polish mobile/responsive layout.
