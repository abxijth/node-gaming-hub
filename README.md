# Node Gaming Hub

A production-ready full-stack rebuild of the Node Gaming Hub website and booking system, replacing the original prototype (`Node Gaming Hub (v2).html`) with a real booking engine, owner/staff admin console, database security, tests and deployment documentation.

**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · shadcn/ui-style components · Lucide · React Router · TanStack Query · React Hook Form · Zod · Supabase (Postgres, Auth, Storage) · Cloudflare Pages + Pages Functions · Cloudflare Turnstile · Vitest · Playwright.

Everything is designed for **free-tier** hosting. There are no paid APIs, no SMS/WhatsApp gateways and no payment gateway integration: payments are **pay at venue** or **direct UPI with manual verification** (a submitted UTR is never auto-verified), and WhatsApp links are prefilled `wa.me` links only.

---

## Features

### Public website
- Home, Zones & equipment, Booking, Membership plans, Events & tournaments, Gallery, Contact & location, Booking success, Privacy policy, Booking terms, 404.
- Premium dark, mobile-first responsive UI with violet + cyan accents, accessible controls, subtle animations and `prefers-reduced-motion` support.
- All content, contact details, opening hours, closures, zones, durations/prices, plans, promotions, events and gallery are database-driven and editable in the admin console.

### Booking engine
- Guest booking: choose zone → players → session length → date → an available start time → contact/payment details.
- Per-resource availability using individually tracked stations (PC Arena: 1 player per station, Console Lounge: up to 4 players per console, VR Zone: 1 player per headset). Overlapping bookings are allowed on different stations, never the same station.
- Session prices, promotions, membership checks/deductions, opening hours, closures and booking constraints are all calculated **server-side** (Postgres functions + Pages Functions).
- Booking statuses: `pending`, `confirmed`, `cancelled`, `expired`, `checked_in`, `completed`, `no_show`.
- Online bookings hold specific equipment for a configurable hold window (`hold_minutes`, default 30 min) and expire automatically.
- Timezone-aware scheduling in `Asia/Kolkata` (`VITE_BUSINESS_TIMEZONE` only controls a display fallback; DB setting `timezone` is authoritative).

### Admin console (`/admin`)
- Roles enforced server-side via Supabase Auth JWTs, RLS and security-definer `admin_*` RPCs:
  - **Staff:** Dashboard, Bookings (confirm/cancel/reschedule/check-in/complete/no-show, walk-ins), Calendar, Memberships (activate/renew/deduct/adjust), Customers, Payments (record venue payments, manually verify/reject UPI references), Messages.
  - **Owner only:** Zones & resources, Pricing & promotions, Website content, Gallery uploads, Events, Opening hours/closures/settings, Staff management, Audit logs.
- CSV exports (with formula-injection protection) for bookings, customers, memberships and payments.

### Security
- Row Level Security on every table: public read only for published/active catalogue data; customer/booking/payment data readable only by active staff/owner; owner-only configuration writes.
- Sensitive operations go through Cloudflare Pages Functions using the service-role key server-side; the browser only ever receives the Supabase anon key.
- Server-side Zod validation, Turnstile CAPTCHA verification, Postgres-backed fixed-window rate limiting, idempotency keys, and database constraints.
- Atomic booking creation with per-zone advisory locks and a GiST exclusion constraint (`booking_resources_no_overlap`) on active resource allocations; overselling is impossible under concurrency.
- CSV formula injection protection; security headers via `public/_headers`.
- Money stored as integer paise; membership balances stored as integer minutes.

---

## Repository layout

```
.
├── src/                       React app (public pages, admin pages, hooks, lib, UI components)
│   ├── components/            Public + admin shared components (ui/, admin/ui.tsx, layouts)
│   ├── hooks/                 useSiteData (public data), useAuth (admin session/profile)
│   ├── lib/                   API client, Supabase client, pricing/formatting/validation helpers, CSV, WhatsApp
│   └── pages/                 Public pages + pages/admin/*
├── functions/                 Cloudflare Pages Functions (/api/*)
│   ├── _lib/                  Server helpers: env types, service client, Turnstile, rate limits, schemas, error mapping
│   └── api/                   availability, quote, bookings, bookings/[reference], payments/upi-reference,
│                              memberships/enquiry, events/register, contact, health, admin/staff
├── supabase/
│   ├── migrations/            Versioned schema, functions, RPCs, RLS and storage policies
│   └── seed.sql               Configurable seed data (safe to re-run; preserves owner edits)
├── tests/db/                  Embedded-Postgres integration suite (queries, concurrency, pricing, RLS, etc.)
├── e2e/                       Playwright tests with self-contained mocked Supabase + /api backend
├── scripts/seed-owner.mjs     Create/promote the owner account using the service-role key
├── docs/                      Deployment, backup/recovery, owner guide, handover checklist
├── public/                    favicon, _redirects (SPA fallback), _headers (security/cache headers)
├── wrangler.toml              Cloudflare Pages config (dist output, nodejs_compat)
└── .env.example, .dev.vars.example
```

---

## Quick start (local development)

Prerequisites: Node.js 20+, npm, a Supabase project (free tier) or a local Supabase instance. No Docker is needed for the automated tests.

```bash
npm install

# 1. Frontend environment (browser-safe values)
cp .env.example .env.local
# Fill VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY.
# For local dev without real Turnstile, set VITE_TURNSTILE_SITE_KEY=dev-bypass.

# 2. Server environment for Pages Functions (local)
cp .dev.vars.example .dev.vars
# Fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
# For local dev without real Turnstile, set DEV_BYPASS_CAPTCHA=true and ENVIRONMENT=development.

# 3. Database: apply migrations in order, then seed
#    (Supabase CLI: npx supabase link --project-ref <ref> && npx supabase db push)
#    Then run supabase/seed.sql in the SQL editor or with psql.

# 4. Create the owner account
SUPABASE_URL="https://<ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
npm run seed:owner -- --email owner@example.com --password "StrongPass123!" --name "Hub Owner"

# 5. Run the frontend
npm run dev
```

To run the compiled frontend **with** Pages Functions locally:

```bash
npm run build
npm run api:dev     # wrangler pages dev dist on http://127.0.0.1:8788
```

Vite dev server (`npm run dev`) serves the frontend only; API calls to `/api/*` need a proxy or `npm run api:dev` with a built `dist`. For full local end-to-end checks without any backend, use the Playwright suite (it mocks Supabase, Turnstile and `/api/**`).

> Without Turnstile keys, `verifyTurnstile` only bypasses when `DEV_BYPASS_CAPTCHA=true` **and** `ENVIRONMENT !== 'production'`. The frontend auto-emits a token when `VITE_TURNSTILE_SITE_KEY=dev-bypass`. This bypass is impossible in production when configured correctly (see `docs/DEPLOYMENT.md`).

---

## Environment variables

### Frontend (`.env.local` / Cloudflare build env) — public
| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key (protected by RLS) |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile site key (or `dev-bypass` for local tests only) |
| `VITE_BUSINESS_TIMEZONE` | Optional fallback timezone label (`Asia/Kolkata`) |

### Pages Functions (`.dev.vars` / Cloudflare runtime secrets) — server-side
| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key (server-only; never expose) |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key for server-side siteverify |
| `ENVIRONMENT` | `production` in production (disables CAPTCHA bypass) |
| `DEV_BYPASS_CAPTCHA` | `true` only for local development/testing; never in production |

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Typecheck (`tsc -b`) + production build to `dist/` |
| `npm run preview` | Preview the built frontend |
| `npm run typecheck` | TypeScript project references check (app, node, functions) |
| `npm test` | Run all Vitest tests (unit + DB integration) |
| `npm run test:db` | Run embedded-Postgres integration suite (`tests/db`) |
| `npm run test:e2e` | Run Playwright E2E suite (mobile booking + desktop public/admin smoke) |
| `npm run seed:owner` | Create or promote the owner account via Supabase Admin API |
| `npm run api:dev` | Run `wrangler pages dev dist` for local Pages Functions |

---

## Testing

### Unit tests (`src/lib/*.test.ts`)
Coverage for CSV escaping/injection protection, WhatsApp link building, booking status helpers, validation schemas, content parsing, time/opening-hours formatting and utility formatting.

```bash
npx vitest run src
```

### Database integration tests (`tests/db/database.test.ts`)
Uses `embedded-postgres` (no Docker, no system Postgres) to boot a temporary PostgreSQL instance, installs roles/schemas (`anon`, `authenticated`, `service_role`, `auth.users`, `auth.uid()`, stubbed `storage`), applies all migrations + seed, and tests through role switching and JWT claim GUCs:

- Pricing, promotions (best single promotion, no stacking, time windows, group size), quotes
- Availability, opening hours, closures, advance booking horizon
- Booking creation, resource allocation, idempotency, oversell prevention, concurrent booking race, GiST exclusion constraint, cancellation and hold expiry
- Status transitions, walk-ins, rescheduling (resource reallocation)
- Membership activation, renewal, check-in/completion minute deductions, expiry and balances
- Payments: pay at venue, manual UPI reference submission (never auto-verified), verification/rejection, recording venue payments
- RLS and grants: anon/auth/service-role boundaries, owner vs staff vs inactive profiles, RPC execute permissions
- Customers, events/registrations, contact messages, membership enquiries, rate limiting

```bash
npm run test:db
```

### E2E tests (`e2e/`)
Playwright runs against the real Vite app with a self-contained mock backend (`e2e/mock-backend.ts`) intercepting Supabase REST/Auth, Turnstile dev bypass and `/api/**` — no network, no Supabase stack, no Docker required.

- `mobile-booking.spec.ts` (Pixel 5 project): mobile navigation & responsive overflow, full guest booking flow with server-priced quote and success page, UPI manual-reference flow (no auto-verification), API error handling for a taken slot.
- `public.spec.ts` (desktop): home, zones, membership enquiry, events, gallery dialog, contact form, legal pages, 404 → booking deep link.
- `admin.spec.ts` (desktop): unauthenticated redirect, invalid login error, owner dashboard/bookings/pricing/maintenance, staff role restrictions and owner-only route guards.

```bash
npx playwright install chromium   # first time only
npm run test:e2e
```

---

## Architecture notes

### Booking flow
1. The browser calls `POST /api/availability` and `POST /api/quote` (Cloudflare Functions → service-role Supabase RPCs `public_get_availability` / `get_booking_quote`). Availability computes units required = `ceil(players / players_per_resource)`, checks opening hours/closures/advance window and returns only start times with enough free resources.
2. On submit, `POST /api/bookings` validates input (Zod), enforces IP + phone rate limits, verifies Turnstile, then calls `create_online_booking(payload)`.
3. `create_online_booking` acquires `pg_advisory_xact_lock(hashtextextended('booking_zone:' || zone_id, 0))`, lazily expires past holds, validates opening hours/closures/alignment/notice, pins the server-side price and best single promotion, validates idempotency key, allocates specific resources (`booking_resources` with `tstzrange` + GiST exclusion constraint `booking_resources_no_overlap`), creates a `pending` booking with `expires_at` and records history. Any failure rolls back the whole transaction.
4. A booking reference + registered mobile number lets guests look up their booking at `/booking/success` or `/api/bookings/[reference]`.

### Pricing model
- `zones.players_per_resource` defines station capacity: PCs = 1, Console Lounge = 4, VR = 1.
- `zone_durations` defines selectable session lengths (`minutes`) and `price_paise` per station.
- Price = duration price × `ceil(players / players_per_resource)`.
- Promotions: percent or fixed discount with optional minimum players, minimum subtotal, days-of-week/time window in IST, date range and max cap. Only the **single best applicable promotion** applies; promotions never stack. Happy Hours = 10% Mon–Fri 17:00–19:00; groups 8+ = 10%, groups 12+ = 15% in the seed.

### Membership minutes
- Balances and purchases are integer minutes; plans have a validity period (days) from activation/renewal.
- A booking can reference a membership code + registered phone; the session is reserved as `payment_method = 'membership'` and minutes are **deducted at check-in** or when moving directly from `confirmed → completed` — never at booking. Each session deducts its booked duration minutes once; membership expiry is checked lazily at use and flipped by maintenance.

### Status lifecycles
- `pending → confirmed | cancelled | expired`
- `confirmed → checked_in | completed | cancelled | no_show`
- `checked_in → completed`
- `pending` holds expire automatically (`expires_at`). Staff confirm/cancel/check-in/complete/no-show from Admin → Bookings; reschedules reallocate resources transactionally.

### Payments
- `pay_at_venue`: staff records cash/card/UPI/other payments (`admin_record_payment`) which recalculate `amount_paid`/`balance`.
- Direct UPI: customer pays the hub's seeded/configured `upi_id` and submits a UTR (`submit_upi_payment_reference`). The booking becomes `payment_status = 'pending_verification'`; staff manually verify/reject in Admin → Payments (`admin_review_payment`). **Customer-submitted UTRs are never auto-verified.**

### Maintenance & expiry
- Lazy expiry: `public_get_availability` and `create_online_booking`/`admin_reschedule_booking` call `expire_pending_bookings()` before checking/allocating slots; lazy membership expiry raises `MEMBERSHIP_EXPIRED`.
- Explicit sweep: `expire_pending_bookings()` and `expire_memberships()` (service-role only) or staff `admin_run_maintenance()` (Dashboard → Run expiry check). Schedule a periodic sweep with pg_cron or a scheduled service-role RPC call (`docs/DEPLOYMENT.md`).

### Admin authorization
- Admin authentication uses Supabase Auth password sign-in (`src/hooks/useAuth.tsx`). The session JWT is used with RLS and `admin_*` RPCs; each RPC derives the actor from `auth.uid()`, checks `is_admin()` (active owner/staff profile), and checks `is_owner()` for owner-only mutations.
- Staff account management (`functions/api/admin/staff.ts`) verifies the caller's Bearer token via Supabase `auth.getUser`, then requires an active owner profile before creating/updating users or resetting passwords with the service-role Admin API.

---

## Documentation

- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Supabase/Cloudflare/Turnstile setup, env vars, migrations/seed, owner seeding, scheduling maintenance, post-deploy checklist, rollback.
- [`docs/BACKUP_AND_RECOVERY.md`](docs/BACKUP_AND_RECOVERY.md) — what to back up, manual/automated backups, restore into a fresh Supabase project, credential-loss runbooks, restore verification, RPO/RTO.
- [`docs/OWNER_GUIDE.md`](docs/OWNER_GUIDE.md) — plain-language guide for the non-technical owner: daily operations, bookings, payments, memberships, pricing/offers, content, staff, troubleshooting.
- [`docs/HANDOVER_CHECKLIST.md`](docs/HANDOVER_CHECKLIST.md) — ownership/account transfer checklist (GitHub, Cloudflare, Supabase, domain, Turnstile, social/contact, backups, final sign-off).
