# ViewFlow Server — Real Estate CRM API

Backend API for **ViewFlow**, a real estate CRM and viewing-calendar app for
agencies and agents. It provides multi-tenant data for properties, leads,
viewings, tasks and activities, public viewing booking, email/WhatsApp
reminders, image uploads and Stripe subscription billing.

This repository is the **API server**. The web client lives in
[viewflow](https://github.com/fahmidurshanto/viewflow).

## Features

- **Auth & multi-tenancy** — register/login with bcrypt-hashed passwords and
  a JWT session in an HttpOnly cookie (`viewflow_token`); a Bearer token is
  also accepted. Every record is scoped to its owning user.
- **Properties** — CRUD for listings (sale/rent; apartment, house, villa,
  commercial, studio; available / under offer / sold-let), with search and
  filters. The list requires auth and only returns your own listings; the
  single-property read is public (owner email stripped) to power the
  booking page.
- **Leads** — pipeline stages (Enquiry → Contacted → Viewing → Offer →
  Closed), buy/rent `intent` (budget is a purchase price for `buy`, monthly
  rent for `rent`; optional — legacy leads keep `intent: null` until set),
  source tracking, budget/preferred location, notes and per-lead activity
  history. There is no per-plan lead quota.
- **Viewings** — scheduling with **double-booking prevention**, per-property
  availability lookup, status updates (Scheduled / Completed / Cancelled /
  No-Show) with feedback, and automatic lead-stage advancement on booking
  and completion.
- **Public booking** — unauthenticated endpoint behind the client's
  `/book/[propertyId]` page; creates or reuses the lead and books the
  viewing, with anti-spam rate limiting.
- **Tasks** — follow-up tasks with priority, status, due date and optional
  lead/property links.
- **Analytics** — dashboard metrics (properties, leads, viewings,
  conversion rate) and a demo-data reset (disabled in production).
- **Activities & notifications** — activity log with read/unread state.
- **Settings** — per-agency profile, email/WhatsApp reminder templates and
  toggles, reminder lead time, and test-send endpoints.
- **Reminders** — an in-process cron scheduler checks every 5 minutes and
  sends each viewing's reminder once the agency's configured lead time
  (`Settings.reminderHoursBefore`, default 2 hours, allowed 0.25–168) is
  reached: email (Gmail SMTP via Nodemailer, using your own `GMAIL_USER` /
  `GMAIL_APP_PASSWORD`) and, on Growth/Enterprise, WhatsApp (Meta WhatsApp
  Cloud API, using your own `WHATSAPP_ACCESS_TOKEN` /
  `WHATSAPP_PHONE_NUMBER_ID`), rendered from the agency's templates and
  toggles. Both channels are optional: without provider credentials in
  `.env`, messages are simulated and only written to the server log. The
  scheduler runs inside this process, so reminders only fire while an
  instance stays alive (see Deployment).
- **Image uploads** — up to 8 images per request (10 MB each) via Multer,
  stored on Cloudinary.
- **Stripe billing** — Checkout sessions for Starter / Growth / Enterprise
  plans (monthly/yearly) for new subscribers, session verification, the
  Stripe billing portal for existing subscribers (plan change, card,
  invoices, cancellation), and a signature-verified webhook that syncs
  subscription state (`checkout.session.completed`,
  `customer.subscription.updated` / `.deleted`,
  `invoice.payment_succeeded` / `.payment_failed`). New accounts start on
  a 30-day Growth-level trial, set server-side at registration.
- **Plan limits** — enforced server-side where the server is the actor:
  Starter is capped at 15 properties on create (Growth/Enterprise
  unlimited; an expired trial cannot add properties), and WhatsApp sends
  (test message, viewing reminders, public-booking confirmation) require
  Growth or above with an active subscription or unexpired trial. PDF
  export is generated in the frontend; `allowPdfExport` is only the flag
  the UI reads — there is no server export endpoint. When a trial expires
  unpaid, property creation and Growth features turn off; other CRUD is
  not locked.
- **Security** — Helmet headers, credentialed CORS locked to exact
  configured origins (no wildcard; localhost/127.0.0.1 on any port only
  outside production), NoSQL-injection sanitization, and rate limits
  (general, stricter on auth and public booking).

## Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js (CommonJS) |
| Framework | Express 5 |
| Database | MongoDB via Mongoose 9 |
| Auth | jsonwebtoken, bcryptjs, cookie-parser |
| Billing | Stripe |
| Uploads | Multer + Cloudinary |
| Email / WhatsApp | Nodemailer (Gmail SMTP, optional), Meta WhatsApp Cloud API (optional) |
| Scheduling | node-cron |
| Security | Helmet, CORS, express-rate-limit |
| Dev | nodemon, dotenv |

## Getting started

Prerequisites: Node.js 20+ (see `.nvmrc` / `engines`), npm, and a MongoDB
database — either a local MongoDB or a free MongoDB Atlas cluster.

```bash
git clone https://github.com/fahmidurshanto/viewflow-server.git
cd viewflow-server
npm ci
cp .env.example .env
```

Then edit `.env`. The minimum to boot locally:

| Variable | Local value |
| --- | --- |
| `NODE_ENV` | `development` (allows a local frontend on any localhost port through CORS) |
| `PORT` | `5000` (or any free port) |
| `MONGODB_URI` | Local: `mongodb://127.0.0.1:27017/viewflow` — Atlas: the `mongodb+srv://...` string from your cluster |
| `JWT_SECRET` | Generate one: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` (the server refuses to boot without a real, 32+ character secret) |
| `FRONTEND_URL` | `http://localhost:3000` (your frontend origin; add extra exact origins to `CORS_ORIGINS` if needed) |

Cloudinary, Gmail, WhatsApp and Stripe variables are optional locally:
without them, image upload and billing endpoints report that they are not
configured, and email/WhatsApp messages are simulated in the server log.

Start it (either command):

```bash
npm run dev            # nodemon with auto-restart
# or
npm start              # plain node, production-style
```

Check it is up — expect `{"status":"online",...}`:

```bash
curl http://localhost:5000/api/health
```

Pair the frontend by pointing it at this API. In the frontend repo's
`.env.local`:

```bash
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

(adjust the port if you changed `PORT`), then start the frontend on
`http://localhost:3000`. Because `NODE_ENV` is not `production` locally,
CORS accepts `localhost` / `127.0.0.1` frontends on any port, so a
frontend dev server on e.g. port 3100 also works against this API. In
production only the exact `FRONTEND_URL` / `CORS_ORIGINS` origins are
accepted — list each deployed/preview origin explicitly, there is no
wildcard.

Optional demo data — `npm run seed` is the single seed path for this
server. It creates/refreshes the demo account (`agent@viewflow.demo`,
`agency_admin`) and loads demo properties, leads, viewings, tasks and
activities owned by that account; only the demo account's data (plus legacy
unowned seed records) is cleared, other tenants are untouched:

```bash
npm run seed
```

The demo password comes from `SEED_DEMO_PASSWORD` when set, otherwise a
random one is generated and printed once — save it from the terminal
output. There is no default demo password. Seeding is refused when
`NODE_ENV=production`, and the demo account must be deleted before any
production use. The in-app demo reset endpoints
(`POST /api/analytics/reset-demo`, `POST /api/settings/reset-demo`) are
disabled unless `ENABLE_DEMO_RESET=true` in a non-production environment,
and additionally require the `agency_admin` role.


### Environment variables

Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` locally, `production` when deployed. Outside production, CORS also allows localhost/127.0.0.1 on any port; in production only exact configured origins pass. |
| `PORT` | No | Port to listen on. Defaults to `5000`. |
| `MONGODB_URI` | Yes | MongoDB connection string (Atlas or local). Falls back to `mongodb://localhost:27017/viewflow`. |
| `JWT_SECRET` | Yes | Secret used to sign session tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. The server refuses to boot with a missing, placeholder or shorter-than-32-characters value. |
| `FRONTEND_URL` | Yes | Primary frontend origin (single URL): credentialed CORS allow-list entry and Stripe redirect base. Locally `http://localhost:3000`. |
| `CORS_ORIGINS` | No | Extra exact CORS origins, comma-separated (e.g. a preview deployment). No wildcards — a `*` entry is ignored. |
| `CLOUDINARY_CLOUD_NAME` | For uploads | Cloudinary cloud name for property images. |
| `CLOUDINARY_API_KEY` | For uploads | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | For uploads | Cloudinary API secret. |
| `GMAIL_USER` | For email | Gmail address used to send reminder email. |
| `GMAIL_APP_PASSWORD` | For email | Google App Password for that account. |
| `WHATSAPP_ACCESS_TOKEN` | No | Meta WhatsApp Cloud API access token for live WhatsApp alerts. Without it, WhatsApp sends are simulated/logged. |
| `WHATSAPP_PHONE_NUMBER_ID` | No | Meta WhatsApp Cloud API Phone Number ID. |
| `WHATSAPP_PHONE` | No | Default recipient phone number (international format) if not set in agency settings. |
| `WHATSAPP_TEMPLATE_NAME` | No | Optional Meta template name (e.g. `hello_world` for sandbox testing outside a 24h reply window). |
| `STRIPE_SECRET_KEY` | For billing | Stripe secret key. Without it, payment endpoints are disabled. |
| `STRIPE_WEBHOOK_SECRET` | For billing | Signing secret for the Stripe webhook endpoint. |
| `SEED_DEMO_PASSWORD` | No (dev only) | Password for the seeded demo account. Unset = random, printed once by `npm run seed`. |
| `ENABLE_DEMO_RESET` | No (dev only) | Set to `true` (non-production only) to enable the `agency_admin`-only demo reset endpoints. Disabled by default. |

## API reference

Roles: self-registered users are `agent`; `agency_admin` is for the seeded
demo account / manually promoted owners. Almost every route is per-tenant
and owner-scoped, so both roles can use it; only the destructive demo
reset endpoints are gated with `requireRole('agency_admin')`.

Base URL: `http://localhost:5000/api`. "Auth" means a valid session cookie
(or Bearer token) is required.

### Health

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | No | Service status |

### Auth — `/auth`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | No | Create an account |
| POST | `/auth/login` | No | Log in (sets session cookie) |
| POST | `/auth/logout` | No | Log out (clears cookie) |
| GET | `/auth/me` | Yes | Current user |

Registration creates the account on a 30-day Growth trial (server-set;
clients cannot choose plan/status/role). There is no endpoint to set your
own plan — plan changes happen only through Stripe (below).

### Properties — `/properties`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/properties` | Yes | List your properties (`status`, `type`, `search` filters) |
| GET | `/properties/:id` | No | Public property detail for the booking page (owner email stripped) |
| POST | `/properties` | Yes | Create property (plan limit enforced) |
| PUT | `/properties/:id` | Yes | Update property |
| DELETE | `/properties/:id` | Yes | Delete property |

### Leads — `/leads`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/leads` | Yes | List leads (`stage`, `search` filters) |
| GET | `/leads/:id` | Yes | Lead detail |
| POST | `/leads` | Yes | Create lead (optional `intent`: `buy` or `rent`) |
| PUT/PATCH | `/leads/:id` | Yes | Update lead fields, including `intent` (`null` clears it) |
| PATCH | `/leads/:id/stage` | Yes | Move lead to another pipeline stage |
| POST | `/leads/:id/activity` | Yes | Add a note/activity to a lead |

### Viewings — `/viewings`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/viewings` | Yes | List viewings (`status` filter) |
| GET | `/viewings/availability` | No | Availability for a property on a date (`propertyId`, `date`) |
| POST | `/viewings` | Yes | Book a viewing (double-booking checked) |
| PATCH | `/viewings/:id/status` | Yes | Update status / feedback |
| POST | `/viewings/public-book` | No | Public booking from the client booking page |

### Tasks — `/tasks`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/tasks` | Yes | List tasks (`status` filter) |
| POST | `/tasks` | Yes | Create task |
| PUT | `/tasks/:id` | Yes | Update task |
| DELETE | `/tasks/:id` | Yes | Delete task |

### Analytics, settings, activities, upload, payment

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/analytics` | Yes | Dashboard metrics |
| POST | `/analytics/reset-demo` | Yes (`agency_admin`) | Reset demo data (only with `ENABLE_DEMO_RESET=true`, never in production) |
| GET | `/settings` | Yes | Agency / reminder settings |
| PUT | `/settings` | Yes | Update settings |
| POST | `/settings/test-email` | Yes | Send a test email |
| POST | `/settings/test-whatsapp` | Yes | Send a test WhatsApp message (Growth+) |
| POST | `/settings/reset-demo` | Yes (`agency_admin`) | Reset demo data (only with `ENABLE_DEMO_RESET=true`, never in production) |
| GET | `/activities` | Yes | Activity feed (`limit`, `unreadOnly`) |
| PUT | `/activities/mark-read` | Yes | Mark activities as read |
| POST | `/activities` | Yes | Create an activity entry |
| POST | `/upload` | Yes | Upload up to 8 property images (`images` field) to Cloudinary |
| POST | `/payment/create-checkout-session` | Yes | Start Stripe Checkout (new subscribers; existing subscribers get `409 EXISTING_SUBSCRIPTION` and must use the portal, so no duplicate subscription is created) |
| POST | `/payment/verify-session` | Yes | Verify a completed Checkout session (ownership-checked) |
| POST | `/payment/create-portal-session` | Yes | Open the Stripe billing portal (plan change, card, invoices, cancellation) |
| POST | `/payment/webhook` | Stripe | Stripe webhook (raw body, signature-verified) |

Plan changes for existing subscribers happen in the Stripe billing
portal, not via a new Checkout. Whether a portal plan change prorates,
and which plans it offers, is governed by your Stripe Dashboard billing
portal configuration (enable plan switching there and add the prices you
want offered; Checkout itself uses ad-hoc prices from `routes/payment.js`).
The webhook then syncs the result back (`customer.subscription.updated`).

## Plans

| Plan | Monthly | Yearly | Property limit | WhatsApp | PDF export |
| --- | --- | --- | --- | --- | --- |
| Starter | $29 | $276 | 15 | No | No |
| Growth | $79 | $756 | Unlimited | Yes | Yes |
| Enterprise | $199 | $1,908 | Unlimited | Yes | Yes |

Plan rules live in `config/plans.js`. Server-enforced: the property cap
(on create) and WhatsApp sends (test message, reminders, public-booking
confirmation — Growth/Enterprise with an active subscription or unexpired
trial). PDF export is generated client-side in the frontend;
`allowPdfExport` is the flag the UI checks, and there is no server export
endpoint to enforce it on. There is no lead quota on any plan. New
accounts get these Growth features during their 30-day trial; if the
trial expires unpaid, property creation is blocked and WhatsApp turns off
until they subscribe (other CRUD keeps working).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start with nodemon (auto-restart) |
| `npm start` | Start with Node |
| `npm run seed` | Seed demo account + data (dev only; refused in production) |
| `npm test` | Run the test suite (built-in `node:test`, no MongoDB needed) |

Tests use the built-in Node test runner (`node:test`, no extra
dependencies) and stub the Mongoose models in the require cache, so
`npm test` passes without a running MongoDB. They cover auth/401 and
DB-down 503 behaviour, tenant ownership scoping, lead stage/intent
validation, regex-escaped search, viewing overlap conflicts, the CORS
origin policy, per-agency reminder lead times and dedupe, plan quota /
WhatsApp gating, public-booking notifications, Stripe checkout guard and
webhook plan mapping, demo-data shape, demo-reset gating and boot-time
secret rejection. They do not exercise a real database or live
Stripe/Gmail/WhatsApp providers.

## Project structure

```text
index.js       App entry: security middleware, rate limits, route mounting
config/        db.js (MongoDB connection), plans.js (plan limits),
               cors.js (credentialed CORS origin policy)
middleware/    auth.js (JWT cookie/Bearer), roles.js (requireRole),
               planAccess.js (plan gating)
models/        User, Property, Lead, Viewing, Task, Settings, ActivityLog
routes/        auth, properties, leads, viewings, tasks, analytics,
               settings, activities, upload, payment
services/      notificationService.js (email/WhatsApp),
               scheduler.js (5-minute in-process reminder cron,
               per-agency reminderHoursBefore lead time),
               demoData.js (shared demo fixtures + reset/seed gates)
utils/         templateEngine.js (reminder message templates),
               validation.js (stage/intent allow-lists, regex escape,
               JWT secret check, viewing overlap)
test/          node:test suite (models stubbed, no MongoDB needed)
seed.js        Demo account + data seeder (npm run seed)
```

## Deployment

Two supported routes. In both: set `NODE_ENV=production` and a strong
`JWT_SECRET` in `.env` (the server refuses to boot without one), point
`FRONTEND_URL` at the deployed frontend origin, and list any extra exact
origins (e.g. preview deployments) in `CORS_ORIGINS` — CORS is
credentialed, there is no wildcard, and localhost is rejected in
production unless explicitly listed. Register the Stripe webhook endpoint
(`https://<your-api>/api/payment/webhook`) in the Stripe dashboard with
`STRIPE_WEBHOOK_SECRET` set to its signing secret, subscribing to
`checkout.session.completed`, `customer.subscription.updated`,
`customer.subscription.deleted`, `invoice.payment_succeeded` and
`invoice.payment_failed`; also configure the Stripe billing portal there
(plan switching / proration behaviour is Stripe-side configuration).

The reminder scheduler is an in-process `node-cron` job (every 5 minutes):
it only fires while this server process stays alive. On Passenger/shared
hosting that idles or recycles the app between requests, reminders are
delayed until traffic wakes the app — and missed entirely once the
viewing time has passed. For reliable reminders keep one instance running
continuously (a VPS/process manager, or a host that does not idle the
app), and run a single instance so two schedulers cannot race the same
reminder. MongoDB can be Atlas or a self-hosted instance; only
`MONGODB_URI` changes.

### Route A — cPanel / Passenger shared hosting (API) + Vercel (frontend)

This is the setup the live demo runs on.

1. Create a subdomain for the API (e.g. `api.example.com`) and a Node.js
   app for it in your hosting panel, with `index.js` as the startup file.
2. In the app folder (terminal access):
   ```bash
   git clone https://github.com/fahmidurshanto/viewflow-server.git .
   npm ci --omit=dev
   cp .env.example .env   # then fill in real values
   mkdir -p tmp && touch tmp/restart.txt
   ```
   `tmp/restart.txt` is how Passenger restarts the app — touch it again
   after every `git pull` or `.env` change.
3. Verify: `curl https://api.example.com/api/health`.
4. Deploy the frontend on Vercel (see the frontend README, Route A) with
   `NEXT_PUBLIC_API_URL=https://api.example.com/api`, then set
   `FRONTEND_URL=https://<your-vercel-domain>` in this `.env` (add preview
   deployment origins to `CORS_ORIGINS` if you need them — `*.vercel.app`
   is not allowed through) and restart with `touch tmp/restart.txt`.
   Note the Passenger idle caveat above: if the host sleeps the app,
   viewing reminders wait for the next request.

### Route B — VPS / Docker / local

```bash
git clone https://github.com/fahmidurshanto/viewflow-server.git
cd viewflow-server
npm ci --omit=dev
cp .env.example .env     # fill in MONGODB_URI, JWT_SECRET, FRONTEND_URL, ...
npm start                # listens on PORT (default 5000)
```

Run it under your process manager (systemd, PM2) or in a Node 20+
container behind a reverse proxy with HTTPS. For local development,
`npm run dev` (nodemon) against a local MongoDB or Atlas works with the
same `.env`.

## Companion repository

- Frontend: [viewflow](https://github.com/fahmidurshanto/viewflow)
  (Next.js 16 + React 19)
