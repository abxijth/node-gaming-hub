# Deploying Node Gaming Hub

This guide covers a production deployment using only free-tier services:

- **Frontend + API:** Cloudflare Pages (static Vite build) + Cloudflare Pages Functions (`functions/`)
- **Database, Auth, Storage:** Supabase (Postgres, Auth, Storage)
- **Bot protection:** Cloudflare Turnstile

The app is a guest-booking site plus an owner/staff admin console. Payment gateways are not required. **Optional booking SMS uses a paid MSG91 account** when explicitly enabled.

---

## 1. Prerequisites

- Node.js 20+ and npm 10+ (use `npm ci` from `package-lock.json`)
- A GitHub repository containing this project
- A Supabase account + project (free tier)
- A Cloudflare account (Cloudflare Pages free tier). You can launch on `<project>.pages.dev` and add a custom domain later.
- A Cloudflare Turnstile widget for the production hostname. Add another widget if you use a separate preview environment.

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
7. `20260101000600_lounge_catalogue.sql` — three PlayStation setups and one sim racing rig; retires the old PC and VR catalogue entries without deleting bookings.
8. `20260101000700_reception_checkout.sql` — staff quotes, atomic walk-in checkout, and reception check-in.
9. `20260101000800_reception_overview.sql` — station board, daily collections, payment ledger, and booking search.
10. `20260101000900_require_staff_activation.sql` — new Auth users must be explicitly approved before they can use the workspace.
11. `20261225075725_games.sql` — game catalogue, cover storage, per-game prices and controller rentals.
12. `20261225075739_wikimedia_catalogue.sql` — Wikidata identifiers and Wikimedia Commons artwork credits.
13. `20261225075740_ps5_controller_limit.sql` — cap the PS5 controller add-on at one.
14. `20261225075743_lounge_player_capacity.sql` — one or two players per PlayStation booking, one driver per sim booking.
15. `20261225131058_showcase_media.sql` — photo and video support for the public Showcase.
16. `20261225131756_showcase_optional_title.sql` — allow Showcase uploads without a title.
17. `20261225150202_manual_upi_safeguards.sql` — unique active UTRs, bounded UPI verification holds and atomic confirmation on manual verification. Check for duplicate historical UTRs before applying; resolve any found, never delete a payment silently.
18. `20261225155323_booking_sms_notifications.sql` — service-only, consented booking SMS outbox; one notification per online booking.

**Option A — Supabase CLI (recommended):**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote
```

**Option B — SQL editor:** run each file in numeric order in the Supabase SQL editor, then run `supabase/seed.sql`. Migration `000400` grants/revokes execute permissions — do not skip it. Prefer the CLI if you plan to use `supabase db push` for updates: it records applied migrations.

When using the CLI, load the seed separately (it uses `on conflict do nothing` so owner edits are preserved):

```bash
psql "<your Supabase connection string>" -f supabase/seed.sql
# or paste supabase/seed.sql into the SQL editor
```

The seed creates example membership plans, opening hours, offers, and site content. Verify those values and enter the lounge’s contact details before sharing the live URL. Set session lengths and prices under **Settings → Rates & offers**; newly configured equipment is not available for online booking until it has an active session rate.

> Contact details (`phone`, `whatsapp_number`, `email`, `address`, `map_url`, `instagram_url`) and `upi_id` are intentionally blank in the seed. Set them in **Settings → Hours & rules**.

### 2.3 Auth configuration

In Supabase Dashboard → Authentication:

- Enable **Email** provider (staff sign in with email + password).
- **Disable public sign-ups** in Authentication settings before publishing. Keep Email/password sign-in enabled. Use `scripts/seed-owner.mjs` for the first owner; the owner creates staff accounts from **Settings → Staff access**.
- Set the **Site URL** to your production URL and add preview/local URLs only if needed.
- Keep JWT expiry at the default or a reasonable value. There is no customer auth — customers book as guests.
- The `on_auth_user_created` trigger creates an inactive staff profile for each new Auth user. The owner seed script and Staff API explicitly assign roles and activate approved users.

### 2.4 Storage

The public `gallery` bucket has a 25 MB storage limit and owner-only writes. From **Settings → Showcase**, owners can upload JPEG, PNG, WebP, or GIF photos up to 5 MB and MP4 or WebM videos up to 25 MB. Titles and captions are optional. Successful uploads publish immediately.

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

After sign-in at `/admin/login`, create staff accounts from **Settings → Staff access** (owner-only).

### 2.6 Maintenance scheduling (expiry)

Booking holds and memberships expire in two complementary ways:

1. **Lazy expiry** runs automatically inside availability checks, booking creation and reschedules: pending holds whose `expires_at` has passed are released before allocation, and expired memberships are rejected at use time.
2. **Background sweep** flips statuses and writes history/transaction rows. Staff can trigger it from **Reception → … → Run expiry check** (`admin_run_maintenance()`), or you can schedule the service-role-only SQL functions.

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
| `SMS_ENABLED` | `true` only after approval | Defaults off; explicitly enables paid MSG91 requests |
| `MSG91_AUTH_KEY` | MSG91 API key | **Secret**; server-only |
| `MSG91_SENDER_ID` | Approved DLT sender/header | Server-only; match both flows |
| `MSG91_FLOW_PAY_AT_VENUE` | Approved MSG91 Flow ID | Pay-at-venue booking request text |
| `MSG91_FLOW_UPI` | Approved MSG91 Flow ID | UPI booking request text |

### Booking SMS activation

1. Register the business as a Principal Entity on an Indian DLT portal, obtain the approved sender/header, and register **both service-message templates** exactly as in `functions/_lib/sms.ts` (`##VAR1##` is the booking reference). Configure the corresponding two MSG91 SMS Flows with that registered DLT template/header and the `VAR1` variable. Confirm pricing, credits, taxes and a provider-side daily spend/volume cap before activation.
2. Set the five `MSG91_*` / `SMS_ENABLED` runtime variables in Cloudflare Pages **Production** only after approvals. Never set the API key as `VITE_*` or commit it. Keep SMS disabled for Preview to avoid sending to test numbers.
3. Make one consented pay-at-venue booking and one consented UPI booking using owned test numbers; verify the text and delivery report inside MSG91. Requests are **pending holds**, never payment receipts or confirmations. A booking without SMS opt-in, or with a membership, sends no SMS.
4. Monitor attempts using a **read-only service/admin SQL query**: `select status, failure_code, count(*) from booking_sms_notifications group by 1,2 order by 1,2;` and check MSG91 delivery reports. `accepted` means MSG91 accepted the request, **not** that the customer received it. No automatic retry is made on failure or unknown delivery; reconcile in MSG91 before manually deciding whether to contact a customer. Booking remains valid even when SMS fails. Sending is capped at 100 SMS attempts per UTC day (a rate-limit failure skips SMS without blocking the booking). Do not replay old `queued` notifications after enabling the provider; only fresh bookings trigger sends.

These messages cost money (including potentially multiple SMS units if the approved template exceeds one segment). The booking page and status lookup remain the source of truth even if the SMS is delayed or undelivered.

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

`public/_redirects` provides the SPA fallback (`/* /index.html 200`). `public/_headers` sets security headers and disables caching on `/api/*`. Static files use Cloudflare Pages' default cache behavior, so a fallback HTML response cannot stay cached as an immutable script.

The current `node-gaming-hub.pages.dev` project uses **Direct Upload**. To deploy an update to that project, sign in with `npx wrangler login`, export the public `VITE_*` build variables listed above, and run these commands from the repository root:

```bash
npm run build
npx wrangler pages deploy dist --project-name node-gaming-hub --branch main
```

Deploy from the repository root so Wrangler also finds and builds `functions/`. Keep the production API and Turnstile secrets in the Pages project, not in the build environment. Apply database migrations before uploading a frontend that uses them.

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

For local API tests, point `.env.local` and `.dev.vars` at a local Supabase instance, use `ENVIRONMENT=development`, and pair `VITE_TURNSTILE_SITE_KEY=dev-bypass` with `DEV_BYPASS_CAPTCHA=true`. Apply the migrations and `supabase/seed.sql`, then run `supabase/fixtures/lounge_pricing.sql` against the **local** database if you want to preview the owner's proposed rates. The fixture also switches the start-time grid to five minutes and lists GTA VI as Coming soon.

Game search uses the public Wikidata and Wikimedia Commons APIs; no provider credentials or account are needed. The game editor looks up artwork on selection and saves attribution for supported reusable Commons files. If there is no reusable image, owners can upload a cover they have permission to use or leave the placeholder.

To provision the approved launch catalogue on a fresh deployment, apply `supabase/fixtures/lounge_pricing.sql` followed by `supabase/fixtures/launch_catalogue.sql`. These are one-time data changes: do not reapply them over catalogue or rate edits made by the owner.

### 3.5 Custom domain

Add your custom domain under Pages → Custom domains and follow the DNS instructions. Enable Always Use HTTPS (Cloudflare default) and keep HSTS enabled through `_headers`.

---

## 4. Post-deployment checklist

- [ ] `GET /api/health` returns `{ "ok": true }` to confirm Pages Functions are deployed. Verify database and Turnstile configuration through the workflows below.
- [ ] Public pages load venue settings, equipment, and plans: `/`, `/zones`, `/membership`, `/booking`, `/contact`, `/privacy`, `/terms`.
- [ ] Configure contact details, address, map URL and UPI ID in **Settings → Hours & rules**; verify the contact page and that UPI booking shows the UPI ID.
- [ ] Owner can sign in at `/admin/login` and see the four stations in Reception.
- [ ] Create a staff account in **Settings → Staff access**; verify staff can manage bookings but cannot open owner-only settings.
- [ ] Make a mobile **Pay at venue** test booking. Match the reference in Reception → Booking confirmations, confirm it as staff, and refresh the customer status page. Cancel the test booking afterward.
- [ ] Submit a test contact enquiry and verify it appears in Inbox. Test a walk-in and its station assignment with the live database before accepting customers.
- [ ] Confirm Turnstile appears in production (not the dev bypass message) and blocks missing/invalid tokens server-side.
- [ ] Check headers on `/` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS) and `Cache-Control: no-store` on `/api/*`.
- [ ] Confirm RLS: using only the anon key, `customers`, `bookings`, `payments`, `profiles`, `audit_logs` return no rows.
- [ ] Run the expiry maintenance job once (Reception menu or scheduled job) and verify no errors.
- [ ] Add the production site URL to Supabase Auth → URL Configuration and Turnstile widget domains.
- [ ] Complete the handover checklist in `docs/HANDOVER_CHECKLIST.md`.

---

## 5. Updates and rollback

- Use pull requests and the test suite before merging (`npm run typecheck && npm test && npm run test:db && npm run test:e2e`). Database tests require no external services (they boot an embedded Postgres).
- Add schema changes as new timestamped migration files in `supabase/migrations/`; never edit applied migrations in production. Apply with `supabase db push` (or SQL editor) before deploying code that depends on them.
- Cloudflare Pages keeps previous deployments: roll back instantly from Deployments → Rollback if a frontend/function release misbehaves.
- For database rollback, restore a backup into a new Supabase project and switch environment variables (see `docs/BACKUP_AND_RECOVERY.md`). Keep the old project intact until verification is complete.
- Rotate secrets immediately if a service-role key or Turnstile secret is exposed: Supabase API settings → rotate service role key, update Cloudflare Pages secrets, redeploy; create a new Turnstile widget/secret if needed.
