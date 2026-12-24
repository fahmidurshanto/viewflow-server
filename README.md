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
  filters. Listing and detail reads also work without auth, which powers the
  public booking page.
- **Leads** — pipeline stages (Enquiry → Contacted → Viewing → Offer →
  Closed), source tracking, budget/preferred location, notes and per-lead
  activity history.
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
- **Reminders** — a cron scheduler checks every 5 minutes for viewings
  starting within 2 hours and sends email (Gmail SMTP via Nodemailer,
  using your own `GMAIL_USER` / `GMAIL_APP_PASSWORD`) and WhatsApp
  (Meta WhatsApp Cloud API, using your own `WHATSAPP_ACCESS_TOKEN` /
  `WHATSAPP_PHONE_NUMBER_ID`) reminders using the agency's templates.
  Both channels are optional: without provider credentials in `.env`,
  messages are simulated and only written to the server log.
- **Image uploads** — up to 8 images per request (10 MB each) via Multer,
  stored on Cloudinary.
- **Stripe billing** — Checkout sessions for Starter / Growth / Enterprise
  plans (monthly/yearly), session verification, billing portal, and a
  webhook that keeps subscription state in sync.
- **Plan limits** — middleware enforces per-plan rules, e.g. Starter is
  capped at 15 properties and WhatsApp features require Growth or above.
- **Security** — Helmet headers, credentialed CORS locked to the frontend
  origin, NoSQL-injection sanitization, and rate limits (general, stricter
  on auth and public booking).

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

Prerequisites: Node.js 20+ (see `.nvmrc` / `engines`), npm, and a MongoDB database (local or Atlas).

```bash
git clone https://github.com/fahmidurshanto/viewflow-server.git
cd viewflow-server
npm install
cp .env.example .env   # then fill in the values
npm run dev            # nodemon, http://localhost:5000
```

Check it is up:

```bash
curl http://localhost:5000/api/health
```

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

Then start the [frontend](https://github.com/fahmidurshanto/viewflow),
which expects this API at `http://localhost:5000/api` by default.

### Environment variables

Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Port to listen on. Defaults to `5000`. |
| `MONGODB_URI` | Yes | MongoDB connection string (Atlas or local). Falls back to `mongodb://localhost:27017/viewflow`. |
| `JWT_SECRET` | Yes | Secret used to sign session tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. The server refuses to boot with a missing, placeholder or shorter-than-32-characters value. |
| `FRONTEND_URL` | Yes | Frontend origin allowed by CORS (credentialed). Defaults to `http://localhost:3000`. |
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
| PUT | `/auth/subscription` | Yes | Update plan / billing cycle |

### Properties — `/properties`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/properties` | Optional | List properties (`status`, `type`, `search` filters) |
| GET | `/properties/:id` | No | Property detail |
| POST | `/properties` | Yes | Create property (plan limit enforced) |
| PUT | `/properties/:id` | Yes | Update property |
| DELETE | `/properties/:id` | Yes | Delete property |

### Leads — `/leads`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/leads` | Yes | List leads (`stage`, `search` filters) |
| GET | `/leads/:id` | Yes | Lead detail |
| POST | `/leads` | Yes | Create lead |
| PATCH | `/leads/:id/stage` | Yes | Move lead to another pipeline stage |
| POST | `/leads/:id/activity` | Yes | Add a note/activity to a lead |

### Viewings — `/viewings`

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/viewings` | Yes | List viewings (`status`, `startDate`, `endDate` filters) |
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
| POST | `/payment/create-checkout-session` | Yes | Start Stripe Checkout for a plan |
| POST | `/payment/verify-session` | Yes | Verify a completed Checkout session |
| POST | `/payment/create-portal-session` | Yes | Open the Stripe billing portal |
| POST | `/payment/webhook` | Stripe | Stripe webhook (raw body, signature-verified) |

## Plans

| Plan | Monthly | Yearly | Property limit | WhatsApp | PDF export |
| --- | --- | --- | --- | --- | --- |
| Starter | $29 | $276 | 15 | No | No |
| Growth | $79 | $756 | Unlimited | Yes | Yes |
| Enterprise | $199 | $1,908 | Unlimited | Yes | Yes |

Plan rules live in `config/plans.js`
and are enforced by `middleware/planAccess.js`.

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
DB-down 503 behaviour, tenant ownership scoping, lead stage validation,
regex-escaped search, viewing overlap conflicts, demo-reset gating and
boot-time secret rejection. They do not exercise a real database.

## Project structure

```text
index.js       App entry: security middleware, rate limits, route mounting
config/        db.js (MongoDB connection), plans.js (plan limits)
middleware/    auth.js (JWT cookie/Bearer), roles.js (requireRole),
               planAccess.js (plan gating)
models/        User, Property, Lead, Viewing, Task, Settings, ActivityLog
routes/        auth, properties, leads, viewings, tasks, analytics,
               settings, activities, upload, payment
services/      notificationService.js (email/WhatsApp),
               scheduler.js (5-minute reminder cron),
               demoData.js (shared demo fixtures + reset/seed gates)
utils/         templateEngine.js (reminder message templates),
               validation.js (stage allow-list, regex escape, JWT secret
               check, viewing overlap)
test/          node:test suite (models stubbed, no MongoDB needed)
seed.js        Demo account + data seeder (npm run seed)
```

## Deployment

Two supported routes. In both: set `NODE_ENV=production` and a strong
`JWT_SECRET` in `.env` (the server refuses to boot without one), point
`FRONTEND_URL` at the deployed frontend origin (CORS is credentialed, so
a wildcard origin will not work with cookies), and register the Stripe
webhook endpoint (`https://<your-api>/api/payment/webhook`) in the Stripe
dashboard with `STRIPE_WEBHOOK_SECRET` set to its signing secret. The
reminder scheduler runs inside this process, so keep at least one instance
running continuously for reminders to fire. MongoDB can be Atlas or a
self-hosted instance; only `MONGODB_URI` changes.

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
   `FRONTEND_URL=https://<your-vercel-domain>` in this `.env` and restart
   with `touch tmp/restart.txt`.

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
