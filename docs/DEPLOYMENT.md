# Deploying Node Gaming Hub

This guide covers a production deployment using only free-tier services:

- **Frontend + API:** Cloudflare Pages (static Vite build) + Cloudflare Pages Functions (`functions/`)
- **Database, Auth, Storage:** Supabase (Postgres, Auth, Storage)
- **Bot protection:** Cloudflare Turnstile

The app is a guest-booking site plus an owner/staff admin console. No paid APIs, SMS/WhatsApp APIs, or payment gateways are required.

---

## 1. Prerequisites

- Node.js 20+ and npm 10+ (use `npm ci` from `package-lock.json`)
- A GitHub repository containing this project
- A Supabase account + project (free tier)
- A Cloudflare account with the domain/zone for the site (Cloudflare Pages free tier)
- Two Cloudflare Turnstile widgets (or one widget with both production and preview domains if you prefer)

Keep all secrets in a password manager and in the provider dashboards. `.env.local`, `.dev.vars`, and service-role keys must never be committed to Git.

---

## 2. Supabase setup

### 2.1 Create the project

1. Create a Supabase project and note:
   - **Project URL** (`https://<ref>.supabase.co`)
   - **anon public key** (safe for the browser; used with RLS)
   - **service_role key** (server-only secret; used by Pages Functions and the owner seed script)
2. Choose a strong database password and store it in your password manager.

### 2.2 Apply database migrations

The database is defined by version-controlled SQL in `supabase/migrations/`:

1. `20260101000000_schema.sql` — tables, constraints, triggers, audit hooks
2. `20260101000100_core_functions.sql` — pricing, opening hours/closures, availability, expiry, JSON builders
3. `20260101000200_booking_functions.sql` — atomic booking creation/reschedule/status/payment RPCs
4. `20260101000300_admin_functions.sql` — memberships, customers, events, messages, maintenance, rate limiting
5. `20260101000400_rls.sql` — Row Level Security policies and function execute grants
6. `20260101000500_storage.sql` — `gallery` storage bucket and policies

**Option A — Supabase CLI (recommended):**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**Option B — SQL editor:** run each file in numeric order in the Supabase SQL editor. Migration `000400` grants/revokes execute permissions — do not skip it.

Then load the seed data (safe to re-run; uses `on conflict do nothing` so owner edits are preserved):

```bash
psql "<your Supabase connection string>" -f supabase/seed.sql
# or paste supabase/seed.sql into the SQL editor
```

The seed creates the initial zones (**PC Arena**, **Console Lounge**, **VR Zone**), durations and prices (₹100/hr PCs, ₹150/hr console, ₹250 per 20-minute VR session), membership plans (Starter ₹1,000/20 hrs, Pro ₹2,000/50 hrs, Elite ₹4,000/120 hrs), opening hours (Mon–Fri 17:00–24:00, Sat–Sun 11:00–24:00 IST), Happy Hours and group promotions, site content, and opening-hours data.

> Contact details (`phone`, `whatsapp_number`, `email`, `address`, `map_url`, `instagram_url`) and `upi_id` are intentionally blank in the seed. Set them after deploying in **Admin → Hours & settings**.

### 2.3 Auth configuration

In Supabase Dashboard → Authentication:

- Enable **Email** provider (staff sign in with email + password).
- **Disable public sign-ups** (Authentication → Providers → Email → disable "Allow new users to sign up"). Staff accounts are created by the owner from Admin → Staff (via the service-role API) or with `scripts/seed-owner.mjs`.
- Set the **Site URL** to your production URL and add preview/local URLs only if needed.
- Keep JWT expiry at the default or a reasonable value. There is no customer auth — customers book as guests.
- The `on_auth_user_created` trigger automatically creates a staff-role profile row for each new auth user; the owner seed script and Staff API promote/set roles explicitly.

### 2.4 Storage

Migration `000500_storage.sql` creates the public `gallery` bucket with:
- file size limit 5 MB
- allowed types: `image/jpeg`, `image/png`, `image/webp`, `image/gif`
- public read, owner-only insert/update/delete policies

Verify it under Storage → Buckets. Gallery uploads from **Admin → Gallery** rely on the authenticated owner session and these policies.

### 2.5 First owner account

Use the seed script with the service-role key from your machine (or a one-off CI job):

```bash
SUPABASE_URL="https://<ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
npm run seed:owner -- \
  --email "owner@yourdomain.com" \
  --password "A-long-unique-password" \
  --name "Hub Owner"
```

Or with environment variables: `OWNER_EMAIL`, `OWNER_PASSWORD`, `OWNER_NAME`.

The script creates the auth user (or updates an existing one), confirms the email, and upserts `profiles` with `role = 'owner'` and `is_active = true`. If the account already exists, passing `--password` resets its password; omitting it leaves the password unchanged.

After sign-in at `/admin/login`, create staff accounts from **Admin → Staff** (owner-only).

### 2.6 Maintenance scheduling (expiry)

Booking holds and memberships expire in two complementary ways:

1. **Lazy expiry** runs automatically inside availability checks, booking creation and reschedules: pending holds whose `expires_at` has passed are released before allocation, and expired memberships are rejected at use time.
2. **Background sweep** flips statuses and writes history/transaction rows. Staff can trigger it from **Admin → Dashboard → Run expiry check** (`admin_run_maintenance()`), or you can schedule the service-role-only SQL functions.

On Supabase projects that support `pg_cron`, schedule a sweep every 5 minutes (run once as the database owner in the SQL editor):

```sql
create extension if not exists pg_cron;

select cron.schedule(
  'ngh-expiry-sweep',
  '*/5 * * * *',
  $$select public.expire_pending_bookings(), public.expire_memberships()$$
);
```

If `pg_cron` is unavailable on your plan, use either:
- a scheduled GitHub Actions workflow (e.g. every 10 minutes) calling the service-role REST RPCs:
  ```bash
  curl -sf -X POST "$SUPABASE_URL/rest/v1/rpc/expire_pending_bookings" \
    -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" -d '{}'
  curl -sf -X POST "$SUPABASE_URL/rest/v1/rpc/expire_memberships" \
    -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" -d '{}'
  ```
  Store the URL/key as GitHub Actions secrets; never put the service-role key in frontend code.
- or the staff "Run expiry check" button during opening hours.

Both `expire_pending_bookings()` and `expire_memberships()` are granted to `service_role` only; `authenticated` staff use `admin_run_maintenance()`, which enforces `is_admin()`.

---

## 3. Cloudflare setup

### 3.1 Turnstile

1. Create a Turnstile widget in Cloudflare Dashboard → Turnstile for your production domain (and preview domain if desired).
2. Save the **site key** and **secret key**.
3. The frontend reads `VITE_TURNSTILE_SITE_KEY`; Pages Functions read `TURNSTILE_SECRET_KEY`.
4. Never set `DEV_BYPASS_CAPTCHA=true` in production. If the Turnstile secret is missing in production, protected endpoints fail closed with `CAPTCHA_NOT_CONFIGURED`.

### 3.2 Environment variables

**Build-time (Cloudflare Pages → Settings → Environment variables):**

| Variable | Value | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Public |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key | Public; RLS protects data |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile site key | Public |
| `VITE_BUSINESS_TIMEZONE` | `Asia/Kolkata` | Optional display default |

**Runtime secrets for Pages Functions (same Settings page, mark as secret where offered):**

| Variable | Value | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | `https://<ref>.supabase.co` | Server-side |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key | **Secret**; server-only |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key | **Secret** |
| `ENVIRONMENT` | `production` | Ensures CAPTCHA bypass is disabled |

Set variables for the **Production** environment (and separately for **Preview** if you use preview deployments — use a preview Turnstile site key and consider a separate Supabase project or read-only preview setup).

Vite inlines `VITE_*` values at build time: after changing any `VITE_*` variable, trigger a new deployment.

### 3.3 Create the Pages project

1. Push this repository to GitHub.
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git → select the repo.
3. Build settings:
   - Framework preset: **None** (or Vite)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/`
   - Node version: 20 (set `NODE_VERSION=20` in build env if needed)
4. Cloudflare Pages automatically detects `functions/` at the repo root and deploys Pages Functions at `/api/*`. `wrangler.toml` in the repo sets `pages_build_output_dir = "dist"` and `nodejs_compat`.
5. Add the environment variables above and deploy.

`public/_redirects` provides the SPA fallback (`/* /index.html 200`) and `public/_headers` sets security/cache headers for `/assets/*` and `/api/*`.

### 3.4 Local development and API testing

```bash
cp .env.example .env.local          # fill VITE_* (dev-bypass site key is fine locally)
cp .dev.vars.example .dev.vars      # fill server secrets; DEV_BYPASS_CAPTCHA=true locally

npm install
npm run dev                         # Vite frontend at http://localhost:5173
```

To run the static build together with Pages Functions locally:

```bash
npm run build
npm run api:dev                     # wrangler pages dev dist on port 8788
```

For production-like local API tests, point `.dev.vars` at your Supabase project with `ENVIRONMENT=development` and either real Turnstile keys or `DEV_BYPASS_CAPTCHA=true`.

### 3.5 Custom domain

Add your custom domain under Pages → Custom domains and follow the DNS instructions. Enable Always Use HTTPS (Cloudflare default) and keep HSTS enabled through `_headers`.

---

## 4. Post-deployment checklist

- [ ] `GET /api/health` returns `{ "ok": true }` (and confirms server config is present).
- [ ] Public pages load seeded settings/content/zones/plans: `/`, `/zones`, `/membership`, `/events`, `/gallery`, `/contact`, `/privacy`, `/terms`.
- [ ] Configure contact details, address, map URL and UPI ID in **Admin → Hours & settings**; verify footer/contact page and that UPI booking shows the UPI ID.
- [ ] Owner can sign in at `/admin/login` and sees Dashboard data.
- [ ] Create a staff account in **Admin → Staff**; verify staff can manage bookings but cannot open owner-only pages (Pricing, Zones, Staff, Hours, Content, Gallery, Events, Audit logs) and receives no owner-only nav items.
- [ ] Make a test booking on mobile: pick zone/players/duration/date/time → details → success page; confirm equipment is allocated and price matches.
- [ ] Confirm Turnstile appears in production (not the dev bypass message) and blocks missing/invalid tokens server-side.
- [ ] Check headers on `/` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS) and `Cache-Control: no-store` on `/api/*`.
- [ ] Confirm RLS: using only the anon key, `customers`, `bookings`, `payments`, `profiles`, `audit_logs` return no rows.
- [ ] Run the expiry maintenance job once (Dashboard button or scheduled job) and verify no errors.
- [ ] Add the production site URL to Supabase Auth → URL Configuration and Turnstile widget domains.
- [ ] Complete the handover checklist in `docs/HANDOVER_CHECKLIST.md`.

---

## 5. Updates and rollback

- Use pull requests and the test suite before merging (`npm run typecheck && npm test && npm run test:db && npm run test:e2e`). Database tests require no external services (they boot an embedded Postgres).
- Add schema changes as new timestamped migration files in `supabase/migrations/`; never edit applied migrations in production. Apply with `supabase db push` (or SQL editor) before deploying code that depends on them.
- Cloudflare Pages keeps previous deployments: roll back instantly from Deployments → Rollback if a frontend/function release misbehaves.
- For database rollback, restore a backup into a new Supabase project and switch environment variables (see `docs/BACKUP_AND_RECOVERY.md`). Keep the old project intact until verification is complete.
- Rotate secrets immediately if a service-role key or Turnstile secret is exposed: Supabase API settings → rotate service role key, update Cloudflare Pages secrets, redeploy; create a new Turnstile widget/secret if needed.
