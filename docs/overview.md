# Socratic Coach Extension

## What it does and why it’s useful

- Chrome side-panel coach: highlight any problem → right-click → “Solve with Socratic Coach.”
- Modes (Hint/Explain/Solve) keep responses aligned to user intent; Hint guides, Solve gives full answers.
- Free tier (5 requests/day) enforced at the edge; Pro unlocks unlimited via Gumroad license verification.
- Lightweight UX: copy buttons on replies, code highlighting, visible paywall and plan status.

## AI core in action

- Edge function `supabase/functions/chat-proxy`:
  - Auth via Supabase JWT; reads `profiles` for subscription_status and usage_count.
  - Enforces free-limit; 402 on quota hit.
  - Calls OpenAI (`gpt-4o-mini`) with mode-specific system prompts.
  - Logs usage/latency to `ai_logs`; increments usage for free users.
- Frontend hook `useChat`:
  - Persists history to `chrome.storage.local`.
  - Tracks session stats (request count, last latency) and shows paywall on 402.

## Analytics at a glance

- Database: `ai_logs` (user_id, mode, latency_ms, success).
- Frontend: session stats toggle in the side panel.
- Events (PostHog-ready): `chat_request_started/finished/error`, `paywall_shown`, `license_activated`, `upgrade_open_gumroad`.

## UX highlights

- Always-visible mode toggle in the header.
- Plan pill shows `Pro • access until <date>` or `Pro • lifetime`; free users see a “free requests left” bar.
- Upgrade modal with Gumroad link and inline license activation; surfaces server errors/status.
- Copy buttons on assistant messages; inline code styles for snippets.

## Payments

- Pro licenses verified via `supabase/functions/verify-license`:
  - Calls Gumroad `/licenses/verify` with `GUMROAD_PRODUCT_ID`.
  - Upserts `profiles` with subscription_status=active, usage_count reset, license key, plan, expiry (bypassing RLS via service role).
- For demo: show screenshots of the Upgrade modal and describe the flow; avoid live purchase in class.
