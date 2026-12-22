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
  (5-minute reminder cron)
- `config/` — `db.js` (Mongo connection), `plans.js` (plan definitions)
- `utils/` — `templateEngine.js` (message templates)
- `seed.js` — demo data seeder (see warning below)

## Run locally

```bash
npm install
cp .env.example .env   # then fill in real values
npm run dev            # nodemon, http://localhost:5000
npm start              # plain node, for production-style runs
```

Warning: `npm run seed` clears the seeded collections and loads demo data.
Never run it against a production database.

## Environment variables

Names only — real values belong in `.env`, never in git. See
`.env.example` and the README table for descriptions.

- `PORT`, `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- Optional WhatsApp: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
  `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_API_VERSION`,
  plus legacy `WHATSAPP_API_KEY` / `WHATSAPP_PHONE`

## Auth

- Login issues a JWT in an HttpOnly cookie; `Authorization: Bearer` also works.
- The server refuses to boot without a real `JWT_SECRET` — there is no
  hardcoded fallback, and adding one back is a security regression.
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
- CORS is credentialed: only `FRONTEND_URL` (comma-separated list allowed),
  localhost, and `*.vercel.app` origins are accepted. Do not switch to a
  wildcard origin.
- Data is tenant-scoped by owner. New queries must filter by the
  authenticated user unless the endpoint is deliberately public.

## Deployment

See README "Deployment" for both supported routes:

- Route A — cPanel/Passenger shared hosting (API) + Vercel (frontend).
  On Passenger, restart by touching `tmp/restart.txt` after every
  `git pull` or `.env` change.
- Route B — VPS / Docker / local with plain `npm start`.

## Tests

There is no automated test suite yet (`npm test` is a placeholder).
Verify changes by booting the server and exercising the affected
endpoints; say plainly what was and was not tested.
