# Reflection (½–1 page)

## Biggest-impact choice
- Separating AI modes (Hint/Explain/Solve) with distinct prompts and enforcing quotas in the edge layer. This kept user expectations clear and protected the free tier while allowing direct “Solve” for Pro.

## Payments integration & testing
- Gumroad license verification in `verify-license` edge function; uses service-role Supabase client to bypass RLS and upsert `profiles` with plan/expiry.
- Tested with valid/invalid licenses, missing envs, and schema mismatches; surfaced server error details back to the Upgrade modal for fast debugging.

## Analytics findings
- `ai_logs` captures latency and success per request; session stats in UI reflect perceived speed.
- PostHog-friendly events (request start/finish/error, paywall shown, license activated) make funnels and error tracing straightforward. Common failures: quota 402 vs. OpenAI errors.

## What to improve with more time
- Add real login (email/magic link) so licenses persist across devices instead of per-anonymous user.
- Stream responses for better perceived latency.
- Build a small dashboard (per-mode latency/success, paywall conversion).
- Polish mobile/responsive layout of the side panel.
