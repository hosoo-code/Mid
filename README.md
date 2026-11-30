# ID PAY — WireMN + Supabase

A Next.js starter for an ID-based one-time payment flow. Admin creates fixed-value IDs; buyers do not create accounts; payment is fulfilled only after a verified Wire webhook.

## Stack
- Next.js 15 App Router
- Supabase Postgres + Auth
- Wire Merchant API hosted checkout (enable the payment operators you want in the Wire project)
- Vercel deployment

## 1. Supabase
1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. In Authentication → Users, create your admin user.
4. Copy that user's UUID.
5. Run: `insert into public.admin_users(user_id) values ('YOUR_AUTH_USER_UUID');`
6. Copy Project URL, anon key and service role key into `.env.local`.

## 2. Environment
Copy `.env.example` to `.env.local`, then fill:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose in NEXT_PUBLIC)
- `WIRE_SECRET_KEY` (server only)
- `WIRE_WEBHOOK_SECRET` (server only; `whsec_...`)
- `NEXT_PUBLIC_SITE_URL` (deployed https URL)

## 3. WireMN
1. In app.wire.mn verify the account and enable your payment operators.
2. Create a project and copy its `sk_live_...` API key.
3. Deploy the app first, then create a webhook endpoint in Wire:
   `https://YOUR_DOMAIN/api/webhooks/wire`
4. Subscribe to `payment_intent.succeeded`.
5. Store the returned webhook signing secret `whsec_...` as `WIRE_WEBHOOK_SECRET`.
6. Complete Wire's endpoint verification in the dashboard.
7. The app creates a PaymentIntent, confirms it, and shows the QPay QR + bank app links from `next_action` (same flow as newidea). The client polls `/api/pay/status/[id]`; the webhook also completes the payment. There is no hosted checkout_sessions endpoint.

## 4. Run locally
```bash
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000. Create an admin account in Supabase and add its UUID to `admin_users`. Sign in at `/admin/login`.

## 5. Deploy
Push to GitHub → import in Vercel → add the same environment variables → deploy. Set `NEXT_PUBLIC_SITE_URL` to your actual HTTPS domain and redeploy. Then configure the Wire webhook as above.

## Important implementation notes
- The API key and service-role key are only used in server code.
- Public clients cannot query payment tables directly; API routes use the service role.
- IDs are atomically moved from `active` to `pending` when checkout starts. Verified `payment_intent.succeeded` marks them `used`.
- Do not treat the success redirect as proof of payment. The signed webhook is the source of truth.
- If checkout creation fails after an ID was moved to pending, the ID may need to be reset by an admin in SQL after confirming no PaymentIntent was created.
- Before production, add admin audit logs, rate limiting / bot protection, expiry cleanup, webhook reconciliation, and monitoring. Do not share API keys or secrets in chat or client-side code.
