# SalonOS

Salon booking and management app for India. One responsive web app (installable as a PWA) with two sides:

- **Customers** (`/`): find salons near you, see services and stylists, book a time, manage bookings.
- **Salon owners and staff** (`/biz`): today's dashboard, day calendar, walk-ins, staff, services, customers, billing, settings.

Everything runs on your own machine and is free: local MongoDB, local Redis, no cloud accounts. Payments, SMS and
WhatsApp are "dummy" or "console" providers: messages and OTP codes are printed in the API log instead of being sent.

The full design (data model, scheduling engine, API list, screens, decisions) is in
[docs/01-design.md](docs/01-design.md).

---

## What you need

| Tool | Version used | Check |
|---|---|---|
| Node.js | 22 or newer | `node -v` |
| pnpm | 10 or newer | `pnpm -v` |
| MongoDB server (`mongod`) | 8.0 | `mongod --version` |
| Redis (`redis-server`, `redis-cli`) | 7 or newer | `redis-server --version` |

On a Mac: `brew install node pnpm mongodb-community redis` (Mongo needs the `mongodb/brew` tap).

SalonOS starts **its own** MongoDB on port **27118** (data in `.data/mongo`) and **its own** Redis on port **6390**
(data in `.data/redis`). It does not touch any other MongoDB or Redis you already run (for example on 27017 / 6379).

## Run it (first time)

```bash
cd salon
pnpm install
cp .env.example .env          # then replace the three change-me secrets: openssl rand -hex 32
pnpm infra:up                 # starts MongoDB (replica set rs0) on 27118 and Redis on 6390
pnpm seed                     # WIPES the local SalonOS database and loads demo data
pnpm dev                      # API :4000 + background worker + web :5173
```

Open **http://localhost:5173**.

Next time you only need `pnpm infra:up` and `pnpm dev`. Stop the databases with `pnpm infra:down`
(`pnpm infra:status` shows if they are running).

### Demo logins (after `pnpm seed`)

| Who | Login | Password | Where |
|---|---|---|---|
| Owner (Priya, "Luxe & Co. Studio") | `priya@salonos.dev` or `9876500001` | `salon1234` | http://localhost:5173/biz |
| Staff (Rohan, sees only his own bookings) | `rohan@salonos.dev` or `9876500011` | `staff1234` | http://localhost:5173/biz |
| Platform admin (API only) | `admin@salonos.dev` | `admin1234` | `/api/v1/admin/*` in Swagger |
| Customer | any Indian mobile number | OTP | http://localhost:5173/login |

**Customer OTP in dev:** the code is printed in the API log and also shown on the login screen as "Dev code".
Customer `9820000010` (Aarav K.) already has past visits. Coupon `FIRST20` gives 20% off a first booking.

Demo salons are around Bandra West, Mumbai. If the browser asks for your location and you are not in Mumbai, pick
"Bandra West" in the location picker to see them nearby.

### Useful URLs

- Web app: http://localhost:5173 (also on your phone over Wi-Fi: use the "Network" address Vite prints)
- API docs (Swagger): http://localhost:4000/api/docs, OpenAPI JSON at `/api/openapi.json`
- Health: http://localhost:4000/api/v1/health

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | API (watch), worker (watch) and web dev server together |
| `pnpm test` | All tests (API uses an in-memory MongoDB replica set; no running services needed) |
| `pnpm typecheck` | TypeScript check of every package |
| `pnpm build` | Production build of API (`apps/api/dist`) and web (`apps/web/dist`) |
| `pnpm seed` | Reset the local database and load demo data |
| `pnpm infra:up` / `infra:down` / `infra:status` | Local MongoDB + Redis |

## How it is built

```
apps/api        Express 5 + TypeScript REST API, Mongoose 9, Zod 4, BullMQ worker
apps/web        React 19 + Vite + React Router + TanStack Query + Tailwind 4 (PWA)
packages/shared Types, Zod request schemas, time/money/phone helpers used by both
docs/           Design doc and the original screen designs
scripts/        Local MongoDB/Redis start/stop
```

- **No double booking.** Every booking (online, walk-in or owner) goes through the same scheduling engine and
  writes one row per 15-minute block into `slotBlocks`, which has a unique index on `(stylistId, slotStart)`.
  The booking, its blocks and its notification rows are written in one MongoDB transaction, so two people
  can never hold the same stylist at the same time. Tests fire 20 bookings at one slot at the same moment and
  check that exactly one wins.
- **Times**: stored in UTC, shown in the salon's timezone (IST). Durations round up to whole 15-minute blocks;
  the customer still sees the real end time.
- **Money** is stored in paise (₹1 = 100 paise), percentages in basis points (1% = 100 bps).
- **Notifications** (confirmation, reminders, cancellation, reschedule, follow-up, feedback) are written to an
  outbox table inside the booking transaction and sent by the worker through BullMQ. With the console provider
  they are printed in the worker log.
- **Plans, featured listings, commission rules, coupons and promotions** all live in the database
  (admin API under `/api/v1/admin`).

## Putting it online

See [DEPLOY.md](DEPLOY.md): free hosting on Render + MongoDB Atlas, so it works on your phone with the laptop off.

## Turning on real providers later

All of these are off by default and need paid or registered accounts, so they are **not** set up:

- **SMS / WhatsApp**: set `MESSAGING_PROVIDER`, `WHATSAPP_ENABLED`/`SMS_ENABLED` and the keys in `.env`. The provider
  classes in `apps/api/src/providers/messaging/` are stubs that need the real API calls filled in.
- **OTP**: `OTP_PROVIDER=console` is refused when `NODE_ENV=production`; a real SMS OTP provider must be added.
- **Payments**: `PAYMENTS_PROVIDER=razorpay` plus keys. The Razorpay provider is a stub. Before using real payments,
  add a refund step for the rare case where a payment is charged but loses a race with another payment on the
  same invoice (it is only logged today).
