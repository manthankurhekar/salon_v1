# SalonOS — Design (step 1, for approval)

Date: 2026-12-19 · Status: **waiting for approval** · Designs: [`docs/designs/`](designs/)
· Checked once by a second reviewer, and its fixes are folded in.

SalonOS is one mobile-first web app with two sides:
- **Customers** find salons near them, see services and stylists, and book.
- **Salon owners and staff** run the day from a phone: dashboard, calendar, walk-ins, staff, services, customers, billing.

The most important part is the **scheduling engine**. It decides which times are free, and the database itself
makes double booking impossible.

## 0. Decisions so far

| # | Decision | Who decided |
|---|----------|-------------|
| D1 | Everything is free and runs locally: MongoDB + Redis on this Mac, no cloud sign-ups, nothing tied to the Meesho account | You |
| D2 | Payments are dummy (a fake provider that always succeeds) | You |
| D3 | A pending booking (needs owner approval) **holds** its slot until the owner accepts or rejects it | You |
| D4 | Bookings are stored as 15-minute blocks. Times round **up** to whole blocks (65 min → 5 blocks = 75 min). Customers see the real end time | You |
| D5 | First version = a working demo on your laptop with sample salons and every MVP screen working end to end. No live deployment yet | My call (you didn't object) |

Everything else marked **(my call)** below is a choice I made. Please check those while reading. They are also
listed together in section 11.

---

## 1. System architecture

```
                         ┌────────────────────────────── one Mac, all free ──────────────────────────────┐
  Phone / laptop         │                                                                                │
  browser (PWA)  ──HTTPS─┼─► web (React + Vite)  ──/api proxy──►  api (Express + TS)  ──►  MongoDB (rs0)  │
                         │    port 5173                            port 4000                port 27118     │
                         │                                            │   ▲                                 │
                         │                                            ▼   │                                 │
                         │                                       Redis (BullMQ)  ◄──  worker (same code)    │
                         │                                         port 6390         sends notifications    │
                         └────────────────────────────────────────────────────────────────────────────────┘
```

- **web**: the React app. It is one app with two areas: `/` for customers and `/biz` for owners and staff.
- **api**: the REST server. It only takes requests and answers them. It never sends messages itself.
- **worker**: a separate process built from the same code. It takes jobs from the queue and sends the
  notifications (confirmations, reminders and so on). If the worker is down, bookings still work and messages
  wait in the queue.
- **MongoDB** runs as a one-node **replica set** (MongoDB needs this mode before it allows transactions).
- **Redis** holds the BullMQ job queue (a list of jobs to run now or later, like "send a reminder at 9 AM").

### Code layout (one repo, pnpm workspaces)

```
salon/
  apps/
    api/        Express + TypeScript (REST API + worker entry point)
    web/        React + Vite + Tailwind + shadcn/ui (PWA)
  packages/
    shared/     Zod schemas, enums, money and IST-time helpers used by BOTH api and web
  scripts/      start/stop local MongoDB replica set + Redis, seed data
  docs/         this design, screenshots, later notes
  .env.example  every setting, with safe dev values and no real secrets
```

Backend, inside `apps/api/src/` (clean layers: route → controller → service → model):

```
config/env.ts          reads env vars and checks them with Zod; the app refuses to start if a secret is missing or weak
lib/                   db, redis, logger (pino, with phone/OTP/token fields hidden), errors, time, money
middleware/            authenticate, requireRole, requireSalonAccess, validate(zod), rateLimit, errorHandler
modules/<feature>/     <feature>.routes.ts  <feature>.controller.ts  <feature>.service.ts  <feature>.model.ts  <feature>.schemas.ts
  auth  salons  services  staff  scheduling  appointments  walkins  dashboard  customers
  billing  notifications  business (plans, listings, commissions, coupons)  admin
providers/             interfaces + implementations, chosen by env vars:
  otp/        ConsoleOtpProvider (dev, prints code)      | later: Msg91, WhatsApp
  messaging/  ConsoleMessagingProvider (dev)              | WhatsAppCloudProvider (stub, off), SmsProvider (stub, off)
  payments/   DummyPaymentProvider (default, always succeeds) | RazorpayProvider (stub, off)
  storage/    LocalDiskStorage (later phase, for photos)
openapi/               builds the Swagger document from the same Zod schemas → served at /api/docs
app.ts  server.ts  worker.ts
```

- **Controllers** only read the request and send the reply.
- **Services** hold the business rules.
- **Models** are the Mongoose schemas.
- Routes never touch models directly.

### Tech choices (inside your stack)

| Area | Choice | Why |
|------|--------|-----|
| Server | Express 5 | It passes async errors to the central error handler on its own |
| Validation + API docs | Zod v4 + zod-to-openapi | One schema both validates the request and writes the Swagger docs, so the docs can't drift from the code |
| DB | Mongoose, latest stable | Your spec |
| Time | `date-fns` v4 + `@date-fns/tz`, in `packages/shared` | Same IST code on server and browser |
| Passwords | `bcryptjs` (cost 12) | Pure JavaScript, nothing native to compile |
| Logs | pino, with phone numbers, OTPs, passwords and tokens hidden | Never log personal data or secrets |
| Font | Inter from `@fontsource-variable/inter`, served from our own app | No call to Google Fonts. Free and offline |
| PWA | `vite-plugin-pwa` | Install prompt plus an offline app shell |
| Versions | Exact versions pinned (`save-exact=true`) | No surprise upgrades |

### Running locally (all free)

- `pnpm infra:up` starts our own `mongod --replSet rs0 --port 27118 --dbpath .data/mongo` and
  `redis-server --port 6390 --dir .data/redis --maxmemory-policy noeviction`. Both binaries are already installed
  through Homebrew. Your existing MongoDB on port 27017 is left alone.
- `pnpm dev` runs api + worker + web together. `pnpm seed` loads sample data that matches the screenshots: Luxe & Co.
  Studio (Bandra West), The Barber Room, Glow Unisex Salon, owner Priya, stylists Rohan / Meera / Imran, and the
  same prices.
- Tests start a throwaway in-memory replica set with `mongodb-memory-server`, using your installed `mongod`, so
  nothing is downloaded.
- If you ever prefer Docker, a `docker-compose.yml` will do the same thing. It's optional.

---

## 2. Database schema and relationships

**Rules for all collections:**
- Every time is stored as a UTC `Date`.
- A salon's own calendar day is a `"YYYY-MM-DD"` string, and a time of day is an `"HH:mm"` string, both in the
  salon's timezone (`Asia/Kolkata`).
- **Money is always whole paise** (₹598 = `59800`), never decimals.
- Percentages are stored as basis points (1% = 100 bps).

```
users ─┬─< refreshTokens                      salons ─┬─< services
       │                                              ├─< staff ──(serviceIds)──> services
       ├── (owner) ──────────────── owns ───────────► ├─< appointments ─< slotBlocks (one per 15 min)
       ├── (staff login) ── linked to ──► staff       │        │
       └── (customer) ──< favourites → salons         │        ├──> salonCustomers (the salon's client list)
                                                      │        ├──> invoices ─< payments
otpChallenges (auto-deleted after 5 min)              │        └──> notifications (outbox + send log)
consentLogs (append-only)                             ├─< reviews
                                                      └── subscription → plans, listings → listingProducts
business config: plans, listingProducts, commissionRules, coupons, promotions, platformSettings, areas
```

### 2.1 Accounts and auth

**users**

| field | type | notes |
|---|---|---|
| accountType | `customer` \| `business` | Customers log in with OTP. Owners and staff log in with a password |
| role | `customer` \| `owner` \| `staff` \| `admin` | `admin` = platform admin (manages plans, commissions) |
| name, phone (`+91XXXXXXXXXX`), email? | | |
| passwordHash? | | business accounts only |
| salonId?, staffId? | ObjectId | owner/staff only. `staffId` links a staff login to its staff record. One salon per owner in the MVP **(my call)**. Access checks read the database, not just the token, so several salons per owner can be added later without a rewrite |
| phoneVerifiedAt? | Date | owners prove their phone with an OTP at sign-up, so nobody can register someone else's number |
| consent | `{ whatsapp: {granted, at, source}, sms: {granted, at, source} }` | current state. Every change is also written to `consentLogs` |
| favouriteSalonIds | ObjectId[] | customers |
| mustChangePassword, status, lastLoginAt | | |

Indexes: unique `{accountType, phone}`, and unique `{accountType, email}` where email is set.

**(my call)** Customer and business accounts are separate even when the phone number is the same. An owner who
books a haircut at another salon uses the customer OTP login. This keeps roles simple.

- **otpChallenges** `{ phone, purpose: login|owner_signup|password_reset, codeHash, attempts, expiresAt }`
  - The code is stored as an HMAC (a keyed hash), never as plain text.
  - A TTL index on `expiresAt` deletes old rows automatically.
  - Each try is counted in one atomic step (done all at once):
    `findOneAndUpdate({attempts: {$lt: 5}}, {$inc: {attempts: 1}})`. 100 guesses sent at the same moment still get
    only 5 tries.
- **refreshTokens** `{ userId, tokenHash, familyId, expiresAt, revokedAt, replacedById }`
  - Supports rotation: every refresh issues a new token.
  - Supports reuse detection: if an old token is used again, the whole family is signed out.
  - 20-second grace window: two tabs (or a tab and the installed app) often refresh at the same moment. Within
    20 s of a rotation, the old token gets a "retry" answer instead of a sign-out. The web app also uses a browser
    lock (`navigator.locks`) so only one tab refreshes at a time.
- **consentLogs** `{ userId, phone, channel, granted, source, at }`
  - Append-only (rows are never edited).
  - Proof of consent, useful under India's DPDP Act.

### 2.2 Salon setup

**salons**

| field | notes |
|---|---|
| ownerId, name, slug, description, phone, photos[] | `slug` (e.g. `luxe-co-studio-bandra`) has a unique index and is used in customer URLs |
| address `{line1, area, city, state, pincode}` | |
| location `{type:"Point", coordinates:[lng, lat]}` | **2dsphere index** for "salons near me". Left unset (not `[]`) until the owner sets it, because the index rejects a point with no coordinates. Required before publish |
| timezone | `"Asia/Kolkata"` |
| openingHours `[{day:0–6, open:"10:00", close:"21:00", closed:false}]` | minutes must be 00/15/30/45 |
| holidays `[{date:"2026-12-25", reason}]` | whole-day closures |
| settings | `bufferAfterMin` (0) · `minLeadTimeMin` (30) · `maxAdvanceDays` (30) · `autoConfirmOnline` (true) · `approvalTimeoutMin` (60) · `cancellationWindowMin` (120) · `gstRateBps` (0) |
| categories[], searchKeywords[] | keywords are built from the salon name, service names and categories, and power search |
| priceFromPaise, ratingAvg, ratingCount | stored copies so list screens load fast. Updated when services or reviews change |
| status | `draft` → `active` (only active salons are shown to customers) · `suspended` |
| subscription `{planId, status, currentPeriodEnd}`, listing `{featuredUntil, premiumUntil}` | business model (section 7) |

**services** `{ salonId, name, category, durationMin, pricePaise, gender: unisex|men|women, description, active, sortOrder }`
- Deleting a service only sets `active: false`. Old bookings keep pointing to it.

**staff** `{ salonId, userId?, name, initials, title, phone?, serviceIds[], workingHours[{day, start, end, off}], breaks[{days[], start, end, label}], timeOff[{from, to, reason}], active, displayOrder }`
- `serviceIds` = which services this stylist can do (eligibility).
- `off: true` on a day = weekly off.
- `breaks` repeat every week (for example lunch 14:00–14:30, Mon–Sat).
- `timeOff` = whole-day leave.
- **(my call)** An owner who also cuts hair adds themselves as a staff member (`userId` = the owner).

### 2.3 Bookings — the core

**appointments** — online bookings, walk-ins and owner-made bookings all go in this **one collection**.
- One booking = one stylist doing all its services, as in the designs ("Haircut + Beard trim · with Rohan").
  **(my call)**
- A family visit, or services split between two stylists, is made as separate bookings.

| field | notes |
|---|---|
| salonId, stylistId | |
| source | `online` \| `walkin` \| `owner` |
| anyStylistRequested | true if the customer picked "Anyone" |
| customer | `{ salonCustomerId, userId?, name, phone? }` |
| items | `[{ serviceId, name, durationMin, pricePaise }]`. A copy is saved at booking time, so later price changes don't rewrite history |
| startAt | start time (UTC) |
| endAt | **real** end: start + total duration (what the customer sees, e.g. 12:50) |
| blockEndAt | **held** end = `startAt + need × 15 min`, where `need` includes the buffer (section 3.1). E.g. 1:00 |
| totalDurationMin, subtotalPaise, discountPaise, totalPaise, couponCode? | |
| status | `pending`, `confirmed`, `in_progress`, `completed`, `cancelled`, `rejected`, `expired`, `no_show` |
| pendingExpiresAt? | when an unapproved request is auto-rejected |
| overrideRules? | true when the owner booked outside hours or over a break (section 3.4) |
| cancellation | `{ by: customer\|salon\|system, reason, at }` |
| rescheduledFrom?, idempotencyKey?, history `[{at, byUserId, action}]`, paymentStatus, invoiceId? | |

Indexes:
- `{salonId, startAt}` and `{stylistId, startAt}`: calendar and dashboard
- `{"customer.userId", startAt}`: "my bookings"
- unique `{"customer.userId", idempotencyKey}`, partial (only where `idempotencyKey` is a string): a double tap on
  "Confirm" can't make two bookings

Every status change is a conditional update that names the expected current status
(`{_id, status: "pending"}` → `confirmed`). If the owner taps Accept at the same moment the auto-expiry runs, only
one of them wins and the other gets 409.

**slotBlocks** — the double-booking guard

| field | notes |
|---|---|
| salonId, stylistId, appointmentId | |
| slotStart | UTC time of a 15-minute block, always on a :00/:15/:30/:45 boundary |

- **Unique index `{stylistId: 1, slotStart: 1}`.** MongoDB refuses a second block for the same stylist at the same
  time, no matter how many requests arrive at once.
- A separate single-field TTL index on `slotStart` (90 days) deletes old blocks. They only matter for future times,
  and appointments keep the history. (MongoDB doesn't allow TTL on a compound index.)
- Blocks are always found and deleted by `appointmentId`.
- The guard only works if the unique index really exists. At startup (and in tests) the app runs `syncIndexes()`
  on every model and **refuses to start** if the `{stylistId, slotStart}` unique index is missing.
- IST is UTC+5:30. 5:30 is a multiple of 15 minutes, so a 15-minute boundary in IST is also one in UTC.

**salonCustomers** — the salon's own client list (owner "Customers" tab)
- Fields: `{ salonId, phone?, name, userId?, visits, lastVisitAt, totalSpentPaise, notes }`.
- Unique `{salonId, phone}` **only where a phone is set** (partial index). Otherwise the second walk-in without a
  phone would clash on "no phone" and fail. A walk-in without a phone always gets a new client row.
- Every booking or walk-in creates or updates one.
- If that phone later logs in to the app, the records get linked.

### 2.4 Billing, reviews, notifications

- **invoices** `{ salonId, appointmentId?, number, customer, items, subtotalPaise, discountPaise, taxPaise, totalPaise, status: draft|paid|void, payments[{method: cash|upi|card|online, amountPaise, provider:"dummy", ref, at}] }`
  - Invoice numbers come from a per-salon counter in a **counters** collection, e.g. `LUX-2026-0001`.
- **reviews** `{ salonId, userId, appointmentId (unique), rating 1–5, text }`. Only for a completed booking.
- **notifications** `{ appointmentId?, userId?, salonId, type, channel, to, templateKey, params, status: queued|sent|skipped|failed, attempts, error?, sendAfter, sentAt }`. This works as an **outbox** (see section 6) and also as a log of every message.

### 2.5 Business model and lookup data (all in the database, nothing hard-coded)

`plans`, `listingProducts`, `commissionRules`, `commissionEntries`, `coupons`, `promotions` (home banner),
`platformSettings` (key → value), `areas` (city areas with coordinates, for picking a location without a paid
maps API). Fields are in section 7.

---

## 3. Scheduling engine

### 3.1 Words used below

- **Block**: 15 minutes of one stylist's time, starting on :00/:15/:30/:45.
- **Blocks needed**: `need = ceil((total service minutes + bufferAfterMin) / 15)`.
  Example: Haircut 45 + Beard trim 20 = 65 min, buffer 0 → `ceil(65/15)` = **5 blocks** (75 min).
- **Working window**: the part of the day when *both* the salon is open *and* the stylist is working.

### 3.2 The engine is a pure function

The core never touches the database. It takes plain data and returns plain data, so it is easy to test in many
cases.

```
computeDay({
  date: "2026-12-20", timezone: "Asia/Kolkata", now,
  salon: { openingHours, holidays, settings },
  stylists: [{ id, serviceIds, workingHours, breaks, timeOff }],
  occupied: Map<stylistId, Set<slotStartMillis>>,   // read from slotBlocks for that day
  serviceIds, totalDurationMin, leadTimeMin          // leadTimeMin = salon setting online, 0 for walk-ins
}) → per stylist: list of free blocks, list of valid start times
```

### 3.3 Steps

```
1. If date is a salon holiday, or the salon is closed that weekday → no times.
   If date is before today or beyond today + maxAdvanceDays → no times.
2. need = ceil((totalDurationMin + bufferAfterMin) / 15)
3. earliest = round UP (now + leadTimeMin) to the next 15-min boundary
4. Stylists to check = the chosen stylist, or ALL active stylists for "Anyone", keeping only those who:
     - can do EVERY selected service (serviceIds ⊇ selected), and
     - are not on weekly off or on leave that day
5. One DB read: all slotBlocks for these stylists for that day. When rescheduling, the booking's own blocks are
   left out, so moving 12:00 → 12:15 with the same stylist works.
6. For each stylist:
     window = salon hours ∩ stylist hours for that day
     free   = every 15-min block inside window,
              minus blocks that touch a break,
              minus occupied blocks
     starts = every block t in free where t ≥ earliest
              AND t, t+15, …, t+15×(need−1) are ALL in free
7. One stylist → return their starts.
   "Anyone"     → return every time at which at least one stylist is free, plus who is free.
   For the time grid, also return the other times inside working hours, marked unavailable,
   so the screen can strike them out like the design.
```

A day has at most about 44 blocks per stylist (11 hours × 4), so this is fast even with many stylists.

### 3.4 Making a booking (the double-booking guard)

```
POST /bookings (or walk-in / owner booking):
  0. If this customer already has a booking with the same Idempotency-Key → return it (200). Done.
     (A retry after a lost answer shows the booking instead of a false "slot taken".)
  Then, inside ONE MongoDB transaction:
  a. Load salon, services, stylist and that day's slotBlocks.
  b. Run computeDay again. If the start time is not valid any more → 409 SLOT_TAKEN.
     (This checks the business rules: hours, breaks, leave, eligibility, lead time.)
  c. Insert the appointment.
  d. Insert `need` slotBlocks: {stylistId, slotStart = start + 15×k}.
     The unique index refuses a block that already exists. This is the real guard. Step b reads a
     snapshot (a frozen view from when the transaction began), so two requests at the same moment can
     both pass b. Only one can pass d.
  e. Create or update the salonCustomer.
  f. Insert notification rows (outbox) for this booking.
  commit → then add the queue jobs (section 6).

Errors that mean "someone else got there first" → 409 SLOT_TAKEN with fresh times:
  - E11000 duplicate key on the slotBlocks index. This is checked with err.keyPattern, so a duplicate
    on any other index is NOT reported as "slot taken".
  - WriteConflict (code 112) if it still fails after the driver's automatic retries.
Any other error → the transaction rolls back (nothing is saved) and the real error is returned.
```

- **"Anyone" at booking time:**
  - List the stylists free for all `need` blocks at that start.
  - Order them by fewest booked minutes that day (to spread the work), then by display order.
  - Try the first one **in its own transaction**. If it ends in SLOT_TAKEN, start a **new** transaction for the
    next stylist. A transaction can't go on after a write error, because MongoDB ends it. That's why the retry
    loop sits outside.
  - If none work → 409.
- **Pending bookings (D3):** they create their blocks right away, so they hold the slot.
  `pendingExpiresAt = min(createdAt + approvalTimeoutMin, startAt)`. A delayed job auto-expires the booking if the
  owner hasn't acted by then. The one-minute sweeper (section 6) also expires any `pending` booking past
  `pendingExpiresAt`, so a lost job or a Redis restart can't leave a slot held forever.
- **Reschedule:** one transaction deletes the old blocks, inserts the new ones and updates the times. If the new
  time is taken, everything rolls back and the old booking stays as it was.
  - The stylist can change too.
  - At a salon that needs approval, a customer's reschedule goes back to `pending` with a new expiry. An owner's
    reschedule stays confirmed. **(my call)**
- **Owner bookings may bend the rules, but never double-book.** When the owner books from the calendar, they can
  tick "outside hours / over a break" (`overrideRules: true`).
  - Step b then skips the hours, break and lead-time checks.
  - Step d still inserts the blocks, so two clients can never overlap.
  - Overlapping on purpose (for example, a second client while hair colour sets) is not supported. **(my call)**
- **Ending a booking:** when a booking is cancelled, rejected, expired, completed or marked no-show, its blocks
  (found by `appointmentId`) **that start after "now"** are deleted in the same transaction as the status change.
  - So a cancelled future booking frees its whole slot.
  - A stylist who finishes 20 minutes early frees the rest of their time for a walk-in. **(my call)**
- **Schedule edits that clash:** if the owner changes hours, breaks or leave and that overlaps existing bookings,
  the API saves the change and returns the list of clashing bookings as a warning. It never cancels them on its own.

### 3.5 Walk-in "who fits" (Add walk-in screen)

For each stylist, starting from `earliest` (now rounded up, lead time 0), look at their **next free gap** today:

| Result | Card label (example) | Tag colour |
|---|---|---|
| The next gap is long enough | "Free from 11:45 AM · fits 65 min" | green |
| Next gap too short, but a later one fits | "Free at 12:00 PM · only 60 min free" + "Fits at 2:00 PM" | amber |
| Nothing fits today | "Fully booked today" | grey, can't select |
| Can't do a selected service | "Doesn't do Facial" | grey, can't select |

Cards are sorted so the stylist who can start soonest comes first, and that card is selected by default.
"Reserve" books at that stylist's first time that fits, using the same transaction as 3.4. The status is
`confirmed`, the source is `walkin`, and the stylist is blocked right away.

### 3.6 Tests that must pass before moving on

- **Unit tests on `computeDay`:**
  - holiday
  - weekly off
  - leave
  - break in the middle
  - break at the start/end
  - salon hours ∩ stylist hours
  - service longer than any gap
  - last start of the day
  - lead time
  - past times today
  - eligibility for some but not all services
  - "Anyone"
  - buffer adding an extra block
  - a 65-minute service needing 5 blocks
- **Integration (Supertest + real replica set):** fire **20 booking requests for the same slot at the same time →
  exactly 1 succeeds and 19 get 409.** Same test for "Anyone" with 3 stylists → exactly 3 succeed.
  Also:
  - reschedule and cancel free the right blocks
  - moving a booking 15 minutes later with the same stylist works
  - the same Idempotency-Key sent twice returns the same booking
  - two walk-ins without a phone both succeed
  - an unapproved pending booking is expired by the sweeper and its slot is freed
  - Accept and auto-expiry at the same moment: exactly one wins

---

## 4. API endpoint list

Base path `/api/v1`. Swagger at `/api/docs`.
- Dates are salon-local `YYYY-MM-DD`. Times are UTC ISO strings. Money is paise.
- Errors look like `{ error: { code, message, details? } }`:
  - `VALIDATION_ERROR` 400
  - `UNAUTHENTICATED` 401
  - `FORBIDDEN` 403
  - `NOT_FOUND` 404
  - `SLOT_TAKEN` / `CONFLICT` 409
  - `RATE_LIMITED` 429
- **Every** route validates params, query and body with Zod, and checks role and ownership. A test sends each
  route the wrong role and expects 403.

Who can call each route: **P** public · **C** customer · **O** owner (own salon only) · **S** staff (own data only)
· **A** platform admin

### Auth and profile

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/auth/otp/request` | P | Send OTP to a +91 phone. 30-second resend wait, max 5 per hour per phone, plus a per-IP limit |
| POST | `/auth/otp/verify` | P | Check the code (max 5 tries) → create the customer on first login, save consent → access token + refresh cookie |
| POST | `/auth/owner/register` | P | Owner signs up (name, phone, email, password) **with an OTP sent to that phone** (`/auth/otp/request` with `purpose: owner_signup`) |
| POST | `/auth/password/forgot` · `/auth/password/reset` | P | Owner/staff reset their password with an OTP sent to their phone |
| POST | `/auth/login` | P | Owner/staff login with email **or** phone + password |
| POST | `/auth/refresh` · `/auth/logout` | any | Rotate / end the session |
| POST | `/auth/password` | O S | Change password (required on first staff login) |
| GET · PATCH | `/me` | any | Profile. Customers can change name and consent (every change goes to `consentLogs`) |

### Customer discovery (works without login)

| Method | Path | What |
|---|---|---|
| GET | `/areas` | Area list for the location picker |
| GET | `/promotions/active` | Home banner (e.g. "20% off your first booking") |
| GET | `/salons?lat&lng&radiusKm&q&category&sort&cursor` | Near-me search using `$geoNear` (distance, "From ₹", rating). `$geoNear` must be the first step and can't be combined with text search, so `q` is matched against `searchKeywords` inside `$geoNear.query` |
| GET | `/salons/popular?lat&lng` | "Popular nearby": featured salons first (with a "Featured" label), then by rating |
| GET | `/salons/recommended?lat&lng` | "Recommended for you": salons near you in categories you booked before. New users get top-rated nearby salons not already in Popular |
| GET | `/salons/:slug` | Details, hours, "Open now", cancellation policy |
| GET | `/salons/:slug/services` · `/staff` · `/reviews` | Tabs on the details screen |
| GET | `/salons/:slug/availability/dates?from&days&serviceIds&stylistId` | Which days in the date strip have any free time |
| GET | `/salons/:slug/availability?date&serviceIds&stylistId=any\|<id>` | Time grid: available + struck-out times |
| POST | `/coupons/check` | `{salonSlug, code, serviceIds}` → discount preview for the booking screen |

### Customer bookings

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/bookings` | C | Create (header `Idempotency-Key`, optional `couponCode`). Pending or confirmed depending on salon setting |
| GET | `/me/bookings?scope=upcoming\|past` | C | My bookings |
| GET | `/me/bookings/:id` | C | One booking (own only) |
| POST | `/me/bookings/:id/cancel` · `/reschedule` | C | Allowed until `startAt − cancellationWindowMin` |
| GET · PUT · DELETE | `/me/favourites[/:salonId]` | C | Favourites |
| POST | `/me/bookings/:id/review` | C | After a completed visit *(phase 2)* |

### Owner and staff — `/biz/salons/:salonId/...`

A middleware checks **in the database** that the user owns `:salonId` (or works there, for staff). So a brand-new
owner isn't blocked by an older token, and `POST /biz/salons` also returns a fresh access token. Staff results are
always limited to their own stylist record, whatever filter they send.

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/biz/salons` | O | Register salon (starts as `draft`) |
| GET · PATCH | `/biz/salons/:sid` | O | Profile, address, location, settings |
| PUT | `/biz/salons/:sid/hours` · POST/DELETE `/holidays` | O | Opening hours, holidays (returns clashes) |
| POST | `/biz/salons/:sid/publish` | O | Go live. Needs hours + at least 1 service + 1 stylist |
| GET · POST · PATCH · DELETE | `/biz/salons/:sid/services[/:id]` | O (S read) | Services (delete = hide) |
| GET · POST · PATCH · DELETE | `/biz/salons/:sid/staff[/:id]` | O (S: self read) | Staff |
| PUT | `/biz/salons/:sid/staff/:id/schedule` | O | Hours, breaks, weekly offs (returns clashes) |
| POST · DELETE | `/biz/salons/:sid/staff/:id/time-off` | O | Leave |
| POST | `/biz/salons/:sid/staff/:id/login` | O | Create a staff login with a temporary password |
| GET | `/biz/salons/:sid/calendar?date&stylistId` | O S | Bookings + working windows + breaks, for the day view |
| GET | `/biz/salons/:sid/appointments?date&status&stylistId&source` | O S | List (`source=walkin` powers "Today's walk-ins") |
| POST | `/biz/salons/:sid/appointments` | O | Owner books into an empty calendar space (may set `overrideRules`) |
| GET | `/biz/salons/:sid/appointments/:id` | O S | Detail |
| POST | `.../appointments/:id/accept` · `reject` | O | Approve / reject pending |
| POST | `.../appointments/:id/start` · `complete` · `no-show` | O S | Move status forward (staff: own only) |
| POST | `.../appointments/:id/cancel` · `reschedule` | O | Owner can always do these |
| GET | `/biz/salons/:sid/walkins/options?serviceIds` | O | The "who fits" cards (3.5) |
| POST | `/biz/salons/:sid/walkins` | O | Create the walk-in and reserve the slot |
| GET | `/biz/salons/:sid/dashboard?date` | O S | Revenue, counts, pending list, upcoming |
| GET · PATCH | `/biz/salons/:sid/customers[/:id]` | O | Client list, history, notes |
| GET · POST | `/biz/salons/:sid/invoices[/:id]` · POST `/:id/payments` · `/:id/void` | O | Billing *(phase 2)* |

### Platform admin, webhooks, health

| Method | Path | Who | What |
|---|---|---|---|
| CRUD | `/admin/plans` · `/admin/listing-products` · `/admin/commission-rules` · `/admin/coupons` · `/admin/promotions` | A | Business model config *(phase 3. Seeded until then)* |
| PATCH | `/admin/salons/:id/listing` · `/subscription` | A | Feature a salon, change its plan *(phase 3)* |
| POST | `/webhooks/razorpay` · `/webhooks/whatsapp` | P (signature checked) | Stubs, off by default |
| GET | `/health` | P | API + DB + Redis status |

---

## 5. Frontend page structure

- **One app, two areas.**
  - **Phone (< 768 px):** bottom tab bar, text-only tabs (active tab in bold), like the designs.
  - **Tablet/laptop (≥ 768 px):** the same screens get a left sidebar with every section, and content gets wider.
  - **(my call)** On wide screens the owner calendar shows all stylists side by side instead of one tab at a time.

### Customer (`/`)

| Route | Screen | Notes |
|---|---|---|
| `/` | **Home** (designed) | Location (browser location → nearest area, or pick from list), search, 6 category chips, offer banner from DB, Popular nearby, Recommended |
| `/search?q&category` | Results | Same salon cards, as a list |
| `/salons/:slug` | **Salon details** (designed) | Photos, rating, address · distance, Open now, Services/Stylists/Reviews pill tabs, "Choose a stylist" (Any/R/M/I), sticky "Book appointment" |
| `/book/:slug` | **Booking**, 4 steps | 1 Services → 2 Stylist (only those who can do all chosen services, plus "Anyone") → **3 Date & time (designed)** → 4 Done. If not logged in, "Confirm" opens the phone/OTP sheet first, then books. A small "Have a code?" row above the confirm bar applies FIRST20 |
| `/login` | Phone + OTP | +91 field, 6-box code, resend timer, consent checkboxes (**unticked by default** (my call): India's privacy law wants a clear opt-in) |
| `/bookings`, `/bookings/:id` | My bookings | Upcoming / Past tabs, status tags, cancel/reschedule (with policy note), "Book again" |
| `/favourites` | Favourites | Saved salons |
| `/profile` | Profile | Name, phone, WhatsApp/SMS consent toggles, log out |

Bottom tabs: **Home · Bookings · Favourites · Profile**.

### Owner / staff (`/biz`)

| Route | Screen | Notes |
|---|---|---|
| `/biz/login`, `/biz/register`, `/biz/forgot` | Login / sign up / reset | Email or phone + password. Sign-up and reset confirm the phone with an OTP |
| `/biz/onboarding` | Salon setup wizard | Details → location (use current location or pick area) → hours → services → staff → publish |
| `/biz` | **Today dashboard** (designed) | Greeting, "+ Add walk-in", today's revenue, 4 count cards, Needs-approval cards with Accept/Reject, Upcoming list |
| `/biz/calendar` | **Calendar day view** (designed) | Date arrows, stylist pill tabs, timeline, coloured blocks, dashed breaks, tap empty space → new booking, floating "+ Walk-in". Week view *(phase 2)* |
| `/biz/walkins`, `/biz/walkins/new` | Today's walk-ins, **Add walk-in** (designed) | Name, +91 phone (optional), service chips, stylist "fits" cards, bottom bar "65 min · 11:45 AM – 12:50 PM · ₹598" |
| `/biz/appointments/:id` | Booking detail (bottom sheet on phone) | Accept/Reject/Start/Complete/No-show/Cancel/Reschedule |
| `/biz/customers`, `/biz/customers/:id` | Customers | Search, visits, last visit, total spent, notes |
| `/biz/more` | More menu (phone) | Staff, Services, Billing, Settings, Plan |
| `/biz/staff`, `/biz/staff/:id` | Staff | Schedule editor: hours per day, weekly off, breaks, leave, services they do, login |
| `/biz/services` | Services | Name, category, duration (15-min steps shown), price |
| `/biz/billing`, `/biz/billing/:id` | Billing *(phase 2)* | Invoices, mark paid (cash/UPI/card/dummy online) |
| `/biz/settings` | Settings | Profile, hours, holidays, booking rules, cancellation policy, notifications |

Owner bottom tabs: **Today · Calendar · Walk-ins · Customers · More**.
**Staff** get Today and Calendar (their own bookings only, no stylist tabs), plus More (profile). They can
start/complete their own bookings but can't add walk-ins in the MVP. **(my call)**

### Status tags (always text + colour)

| Tag | Background / text | Used when |
|---|---|---|
| Confirmed | `#DCEBDD` / `#1F5A33` | confirmed (online or owner booking) |
| Needs approval / Pending | `#F6E7C8` / `#7A4B00` | pending |
| Walk-in | `#E1E6F3` / `#2F3E73` | confirmed walk-in |
| Completed | `#E7E3DD` / `#4A453F` | completed |
| In progress, Cancelled, Rejected, No-show | neutral styles in the same family | the rest |
| Break | dashed border, no fill | stylist break on the calendar |

### Shared building blocks

- **Design tokens in Tailwind:**
  - colours: `bg #FBF8F3`, card white with `#E8DFD3` border, `beige #EFE6DA`, `charcoal #2B2A28`, `muted #5C564F`
  - font: Inter
  - corners: about 16 px on cards, pill-shaped chips
  - touch targets: at least 44 px
- **Components:**
  - layout: `AppShell` (bottom tabs ↔ sidebar), `ConfirmBar` (sticky bottom action), `BottomSheet`
  - booking: `DateStrip`, `TimeSlotGrid`, `StylistPicker`, `StylistFitCard`
  - display: `StatusTag`, `SalonCard`, `StatCard`, `Price` (₹ with Indian grouping: ₹8,450), `Time` (IST, "11:45 AM")
  - screen states: `Skeleton` (loading), `EmptyState`, `ErrorState` (with Retry). Every screen uses all three
- **Data:** TanStack Query.
  - Availability is always fetched fresh (never cached for long), and it refetches after a 409.
  - The service worker caches only the app shell, **never API answers**. That way nobody sees stale free times.

---

## 6. Notifications

**Flow:**
1. A booking change writes `notifications` rows **inside the same transaction** (this is an "outbox": a to-do list
   saved together with the booking).
2. After commit, the API adds BullMQ jobs.
3. The worker sends each message through the messaging provider and marks the row `sent`, `skipped` or `failed`.
4. A sweeper job runs every minute and re-queues any due row stuck in `queued`.
5. So a crash between "booking saved" and "job added" can't lose a message.

| Message | When |
|---|---|
| Booking request received / confirmed | On create (pending vs confirmed) and on accept |
| Rejected / expired | Owner rejects, or approval times out |
| Reminder | 24 h and 2 h before (skipped if booked later than that). Delayed jobs with id `reminder:<apptId>:24h` |
| Cancelled | Either side cancels. Reminder jobs are removed |
| Rescheduled | Old reminders removed, new ones added |
| Feedback request | 2 h after completion |
| Follow-up ("book again") | 21 days after completion, sent only between 10:00 and 20:00 IST |

Rules:
- The worker re-reads the booking before sending. It skips if the booking was cancelled, or if its start time no
  longer matches the time saved in the message (`params.forStartAt`). So a leftover job never sends a wrong
  reminder.
- A reschedule or cancel marks the old reminder rows `skipped` in the same transaction.
- The sweeper re-queues only rows that are still `queued` **and** due (`sendAfter ≤ now`). It also expires overdue
  pending bookings (section 3.4).
- **Channel choice:** WhatsApp if `WHATSAPP_ENABLED=true` and the customer opted in. Otherwise SMS if enabled and
  opted in. Otherwise nothing is sent and the row is marked `skipped (no consent)`. In dev the Console provider
  prints every message to the terminal.
- Walk-ins without an app account get no messages in the MVP, because there's no recorded consent. **(my call)**
- Message text lives in template files with a `templateKey`. WhatsApp needs Meta-approved templates, so the keys
  will map to those later.

---

## 7. Business model — configured in the database

| Collection | Fields | Used for |
|---|---|---|
| plans | `code, name, pricePaise, period, features{maxStaff, maxServices, onlineBooking, whatsappReminders, premiumAnalytics, featuredSlots}, trialDays, active` | Subscription plans. A `requireFeature('premiumAnalytics')` middleware reads the salon's plan (cached for 60 s) |
| listingProducts | `code, name, kind: featured\|premium, placement, pricePaise, durationDays` | Featured / premium listings. Featured salons are boosted in "Popular nearby" and always labelled "Featured" |
| commissionRules | `scope: global\|plan\|salon, planId?, salonId?, source: online, type: percent\|flat, valueBps\|valuePaise, capPaise?, effectiveFrom/To, active` | When an online booking completes, the most specific rule (salon > plan > global) writes a `commissionEntries` row: `{appointmentId (unique), amountPaise, ruleId, status}` |
| coupons | `code, type, valueBps\|valuePaise, maxDiscountPaise, firstBookingOnly, validFrom/To, usageLimit, active` | FIRST20 etc. |
| promotions | `title, subtitle, couponCode?, placement: home_banner, validFrom/To, active` | The dark offer card on Home |
| platformSettings | `key, value` | Default trial days, default salon settings, etc. |

The MVP seeds a "Free" plan for every salon and a FIRST20 banner. Charging for plans, listings and commissions
comes in phase 3. Nothing about money rules lives in code.

---

## 8. Security and privacy

- **Secrets:** only from env vars. `.env.example` has placeholders. The app refuses to start if a JWT secret is
  shorter than 32 characters.
- **Tokens:**
  - Access JWT (HS256) lives for 15 minutes and is kept in memory.
  - Refresh token lives for 30 days in an `httpOnly`, `SameSite=Strict` cookie, scoped to `/api/v1/auth`.
  - The refresh token rotates on every use, and reusing an old one is detected (with the 20 s grace window, 2.1).
  - The cookie is marked `Secure` only in production. So the demo also works from your phone over home Wi-Fi
    (`http://<laptop-ip>:5173`). Over plain Wi-Fi the phone can't use browser location or "install app", because
    browsers allow those only on HTTPS or localhost. The area picker covers location, and install can be tried on
    the laptop. **(my call)**
- **OTP:**
  - 6 digits, valid for 5 minutes, max 5 wrong tries (counted atomically, 2.1), stored hashed.
  - The Console provider prints it only when `OTP_PROVIDER=console`. The app won't start with that setting when
    `NODE_ENV=production`.
- **Passwords:** bcrypt cost 12, at least 8 characters. Staff must change their temporary password at first login.
- **Every route:** Zod validation (strict, so unknown fields like `$where` are rejected), authentication, role
  check, salon ownership check, staff-self check.
- **Request limits:** `helmet` (safe HTTP headers), CORS allowlist, rate limits stored in Redis on OTP, login and
  booking. A customer can hold at most 3 upcoming bookings per salon, so nobody can hog slots. **(my call)** Two
  requests at the very same moment could slip through to 4. That's fine for the MVP.
- **Logs:** pino hides phone, OTP, password, token and authorization fields.
- **Consent:** saved with time and source, with full history in `consentLogs`.

---

## 9. Testing approach

- **Vitest unit tests:** scheduling engine (3.6), money and IST helpers, permission checks, notification channel
  choice.
- **Vitest + Supertest integration tests** against a real in-memory replica set: every endpoint's happy path,
  validation errors, the wrong-role → 403 matrix, the 20-request race test, reschedule/cancel freeing blocks.
- **Queue:** the notification code talks to a small `Queue` interface. Tests use an in-memory version. One test
  uses the real local Redis and is skipped if Redis isn't running.
- **Frontend:** Vitest + Testing Library for the key components (slot grid, date strip, fit cards, status tags).
  Playwright click-through tests for the main flows in phase 2.
- **A module counts as "done" only when** typecheck, lint and all tests pass, and I've clicked through its screens
  in a real browser at 390 px and at laptop width.

---

## 10. Phased roadmap

**Phase 0 — Foundation.**
- Monorepo, TypeScript strict, ESLint/Prettier, env config, error handler, logger, `/health`, Swagger shell.
- Local Mongo replica set + Redis scripts, test harness.
- Design tokens, Inter, base components, AppShell (tabs ↔ sidebar), PWA manifest, seed script.
- The seed uses the names and prices from the screenshots. Some numbers on screen will differ a little from the
  mock-ups, because the real rules compute them. For example, Luxe shows "From ₹199" (its cheapest service), and
  15-minute rounding moves some free times.

**Phase 1 — MVP, built and tested one module at a time, in your order:**

| # | Module | Done when |
|---|---|---|
| 1 | Auth and roles | OTP (console) login with consent; owner register (phone OTP) / login / password reset; staff login; refresh/logout; role + salon guards; 403 matrix test |
| 2 | Salon registration | Onboarding wizard, hours, holidays, location, publish; near-me search with 2dsphere; Home + Salon details screens on real data |
| 3 | Services | CRUD + screen; "From ₹" and search keywords stay up to date |
| 4 | Staff | CRUD, schedule editor (hours, breaks, weekly off, leave, eligibility), staff login |
| 5 | Scheduling engine | `computeDay` + availability API + slotBlocks + booking transaction; all 3.6 tests incl. the 20-request race |
| 6 | Customer booking flow | 4-step booking matching the design, OTP-at-confirm, FIRST20 coupon, My bookings, cancel/reschedule with policy |
| 7 | Walk-ins + calendar | "Who fits" cards + reserve; calendar day view with stylist tabs, dashed breaks, floating "+ Walk-in", tap-to-book |
| 8 | Owner dashboard | Revenue (MVP = total of today's completed bookings; becomes money collected once billing exists), counts, accept/reject, upcoming, auto-expiry of pending; basic Customers list |
| 9 | Basic notifications | Outbox + BullMQ worker + Console provider: confirmed, pending, rejected/expired, reminders, cancelled, rescheduled |

**Phase 2 — Complete the salon:** billing with dummy payments and invoices, customer detail and notes, reviews +
feedback and follow-up messages, favourites polish, calendar week view, photo uploads
(local disk), time blocks for part-day leave, Playwright tests.

**Phase 3 — Business model:** plans + feature gating, featured/premium listings, commission ledger, platform
admin screens, premium analytics.

**Phase 4 — Real providers and going live (only when you decide):** WhatsApp Cloud API, an SMS provider and
Razorpay behind the existing interfaces; hosting on free tiers. Nothing in phases 0–3 needs a paid account.

---

## 11. My calls — please check these

1. Separate customer and business accounts, even for the same phone number (2.1).
2. An owner can also be a stylist (2.2).
3. Finishing early or cancelling frees only the blocks after "now" (3.4).
4. Schedule edits that clash with bookings warn the owner and never auto-cancel (3.4).
5. The walk-in screen picks the stylist who can start soonest by default. Amber cards can be reserved at their
   later "fits at" time (3.5).
6. Consent checkboxes are unticked by default. Walk-ins without an account get no messages (5, 6).
7. Staff can't add walk-ins in the MVP. They see and update only their own bookings (5).
8. Max 3 upcoming bookings per customer per salon (8).
9. "Appointments" count on the dashboard = every booking today, walk-ins included. "Walk-ins" = just the walk-ins.
   Revenue = completed bookings until billing exists (10).
10. Location without a paid maps API: browser location → nearest seeded area, or pick from a list (5).
11. On wide screens the calendar shows all stylists side by side (5).
12. Calendar week view, billing and reviews come in phase 2. The FIRST20 coupon moved into the MVP so the home
    banner isn't a broken promise (10).
13. One booking = one stylist for all its services. Families or split services = separate bookings (2.3).
14. Owner bookings can go outside hours or over a break, but can never overlap another booking. Overlapping on
    purpose (e.g. while colour sets) isn't supported (3.4).
15. One salon per owner in the MVP. Access checks read the database, so more salons can be added later (2.1).
16. Owners confirm their phone by OTP at sign-up, and owners/staff reset passwords by OTP (4).
17. A customer reschedule at a salon that needs approval goes back to pending. An owner's reschedule stays
    confirmed (3.4).
18. Testing on your real phone works over home Wi-Fi without HTTPS, except browser location and "install app" (8).

**Next step after your approval:** a short build plan for Phase 0 + Module 1. Then I build, test, and show you the
result before starting Module 2.
