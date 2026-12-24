# ViewFlow Server — Agent Guide

Backend API for ViewFlow, a Real Estate CRM SaaS for agencies. The frontend
(Next.js) lives in the companion `viewflow` repository; this repo is API-only.
Read `README.md` for the full API reference and deployment routes.

## Stack

- Node.js + Express 5, CommonJS plain JavaScript (no TypeScript, no build step)
- MongoDB via Mongoose 9
- JWT auth (HttpOnly cookie, Bearer fallback), bcryptjs password hashing
- Stripe (checkout, billing portal, webhooks), Cloudinary (property images)
- Nodemailer/Gmail SMTP email, WhatsApp alerts (Meta Cloud API)
- Helmet, CORS, rate limiting; node-cron reminder scheduler

## Structure

- `index.js` — app entry: middleware, route mounting, scheduler start
- `routes/` — one file per resource: `auth`, `properties`, `leads`,
  `viewings` (incl. public booking), `tasks`, `analytics`, `settings`,
  `activities`, `upload`, `payment`
- `models/` — Mongoose schemas: `User`, `Property`, `Lead`, `Viewing`,
  `Task`, `Settings`, `ActivityLog`
- `middleware/` — `auth.js` (JWT guard), `planAccess.js` (plan limits)
- `services/` — `notificationService.js` (email/WhatsApp), `scheduler.js`
  (5-minute in-process reminder cron; per-agency
  `Settings.reminderHoursBefore` lead time, 0.25–168h, default 2)
- `config/` — `db.js` (Mongo connection), `plans.js` (plan definitions +
  feature gating), `cors.js` (credentialed CORS origin policy)
- `utils/` — `templateEngine.js` (message templates)
- `seed.js` — demo account + data seeder, the single seed path (see warning below)
- `services/demoData.js` — shared demo fixtures, reset/seed gates
- `middleware/roles.js` — `requireRole` gate for admin-only endpoints
- `utils/validation.js` — stage/intent allow-lists, regex escape, JWT secret check, viewing overlap
- `test/` — `node:test` suite (models stubbed in require cache, no MongoDB)

## Run locally

```bash
npm ci
cp .env.example .env   # then fill in real values (see README minimum set)
npm run dev            # nodemon, http://localhost:5000
npm start              # plain node, for production-style runs
# health: curl http://localhost:5000/api/health
# frontend pairing: NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

Warning: `npm run seed` creates/refreshes the demo account
(`agent@viewflow.demo`, `agency_admin`) and reloads its demo data. The demo
password comes from `SEED_DEMO_PASSWORD` or is generated and printed once —
there is no default. Seeding is refused with `NODE_ENV=production`; delete
the demo account before any production use. The reset-demo endpoints need
`ENABLE_DEMO_RESET=true` (non-production) plus the `agency_admin` role.

## Environment variables

Names only — real values belong in `.env`, never in git. See
`.env.example` and the README table for descriptions.

- `PORT`, `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`,
  optional `CORS_ORIGINS` (extra exact origins, comma-separated)
- Dev/demo only: `SEED_DEMO_PASSWORD`, `ENABLE_DEMO_RESET`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- Optional WhatsApp: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
  `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_API_VERSION`,
  plus legacy `WHATSAPP_API_KEY` / `WHATSAPP_PHONE`

## Auth

- Login issues a JWT in an HttpOnly cookie; `Authorization: Bearer` also works.
- The server refuses to boot without a real `JWT_SECRET` (missing,
  placeholder, or <32 characters) — there is no hardcoded fallback, and
  adding one back is a security regression.
- `protect` never invents a fallback/demo user: when MongoDB is down it
  returns 503. Keep it that way.
- Roles are `agent` (self-registered default) and `agency_admin` (seeded
  demo / promoted owners). Routes are per-tenant owner-scoped for both
  roles; `requireRole('agency_admin')` gates only the demo reset endpoints.
  Do not gate ordinary tenant routes by role without a migration for
  existing `agent` accounts.
- Cross-site deployments (frontend on another domain) need
  `NODE_ENV=production` and an https `FRONTEND_URL` so the cookie is sent
  with `SameSite=None; Secure`.

## Key rules — do not break these

- Never commit `.env` or any secret. `.env.example` holds names and
  placeholders only.
- Plan/billing changes happen only through Stripe: checkout, the
  signature-verified webhook (`STRIPE_WEBHOOK_SECRET` required — unsigned
  events are rejected), and verify-session with an ownership check. There
  is intentionally no endpoint that lets a user set their own plan.
- `GET /api/properties` requires auth and returns only the caller's
  properties. The public single-property endpoint used by the booking page
  strips the owner email — keep it that way.
- CORS is credentialed and exact-origin only (`config/cors.js`):
  `FRONTEND_URL` plus `CORS_ORIGINS` entries always; localhost/127.0.0.1
  on any port only when `NODE_ENV != production`. No wildcard, no
  `*.vercel.app` — preview origins must be listed in `CORS_ORIGINS`.
- Lead `intent` is `'buy' | 'rent' | null`; null means unknown (legacy
  leads) — never default it to `'buy'`. Rent budgets are monthly, buy
  budgets are purchase prices; keep them separate in any totals.
- WhatsApp sends are plan-gated server-side on every path (test endpoint,
  scheduler reminders, public-booking confirmation) via
  `hasPlanFeature(user, 'allowWhatsApp')` — plan flag plus active
  subscription/unexpired trial. New WhatsApp paths must gate the same way.
  PDF export has no server endpoint (`allowPdfExport` is a frontend flag)
  and there is no lead quota; do not claim either is server-enforced.
- Existing Stripe subscribers change plan via the billing portal, not a
  new Checkout (checkout returns 409 for them, preventing duplicate
  subscriptions); proration is Stripe portal configuration, and the
  webhook syncs `customer.subscription.updated` back.
- Data is tenant-scoped by owner. New queries must filter by the
  authenticated user unless the endpoint is deliberately public.

## Deployment

See README "Deployment" for both supported routes:

- Route A — cPanel/Passenger shared hosting (API) + Vercel (frontend).
  On Passenger, restart by touching `tmp/restart.txt` after every
  `git pull` or `.env` change. The reminder scheduler is in-process:
  if Passenger idles/recycles the app, reminders wait for the next
  request (and are missed after the viewing passes) — one always-on
  instance is required for reliable reminders.
- Route B — VPS / Docker / local with plain `npm start`.

## Tests

`npm test` runs the built-in `node:test` suite in `test/` — no extra
dependencies and no MongoDB needed (models are stubbed in the require
cache; route handlers, middleware and helpers run for real). It does not
exercise a real database, so for DB-touching changes also boot the server
on an alternate port and exercise the affected endpoints; say plainly what
was and was not tested.
