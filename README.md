# Socratic Coach: Chrome Extension + Supabase + Gumroad

This repo contains a production-ready Chrome Extension that turns any problem on the web into an interactive Socratic coaching session.

## Features

- **Chrome Extension (MV3)** with side panel
- Context menu: highlight text → “Solve with Socratic Coach”
- React + Tailwind UI with markdown, code blocks and LaTeX
- Supabase Edge Function `chat-proxy` calling OpenAI (Socratic prompt)
- Free tier: 5 requests per user
- Pro tier: activate via Gumroad license key
- Usage & latency logging in `ai_logs` + PostHog events

## Setup (High level)

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Environment variables (Vite)**

   Create `.env`:

   ```bash
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   ```

3. **Supabase**

   - Run `supabase/schema.sql` against your project.
   - Deploy edge functions from `supabase/functions/chat-proxy` and `supabase/functions/verify-license`.
   - Configure env vars on Supabase:
     - `OPENAI_API_KEY`
     - `SUPABASE_URL`
     - `SUPABASE_ANON_KEY`
     - `GUMROAD_PRODUCT_ID`

4. **Gumroad**

   - Create a product with license keys enabled.
   - Copy the product's `product_id` into `GUMROAD_PRODUCT_ID` env on Supabase.
   - Put your product URL into `UpgradeModal.tsx` (`your-gumroad-product-url-here`).

5. **Run extension in dev**

   ```bash
   npm run dev
   ```

   Then build:

   ```bash
   npm run build
   ```

   Load the generated extension from `dist/` in Chrome (Developer Mode → Load unpacked).

This is ready to be demoed for a university project including AI core, payments, analytics and a polished UX.
