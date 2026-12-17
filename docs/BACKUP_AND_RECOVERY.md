# Backup and Recovery Guide

Node Gaming Hub stores bookings, customers, memberships, payments and audit logs in Supabase Postgres, and gallery images in Supabase Storage. The frontend and API are stateless on Cloudflare Pages and can be rebuilt from GitHub at any time.

Keep this guide with the project handover documents. Backups contain personal data (names, mobile numbers, email addresses) — store them encrypted and restrict access.

---

## What must be backed up

| Asset | Where it lives | Backup method | Frequency |
| --- | --- | --- | --- |
| Postgres database (public schema, auth users) | Supabase project | Dashboard backups / `pg_dump` / `supabase db dump` | Daily automated if available + weekly export kept offline |
| Gallery images | Supabase Storage bucket `gallery` | Storage download / `supabase storage` CLI / object copy | Weekly and before bulk uploads |
| Source code | GitHub repo | Git history + owner retains ownership | Continuous |
| Frontend/function env vars | Cloudflare Pages settings, Supabase keys, Turnstile keys | Password manager (encrypted) | On every change |
| Domain/DNS, Cloudflare config | Cloudflare account | Password manager + registrar access + export DNS records | On every change |
| Operational config (owner edits) | Supabase tables (`settings`, `site_content`, `zones`, `zone_durations`, `resources`, `plans`, `promotions`, `opening_hours`, `closures`) | Included in database backup | Same as database |

> Supabase free-tier backup retention and PITR availability can change. Check your project's Database → Backups page. Do not rely solely on provider backups: keep periodic logical exports under your own control.

---

## Manual backup procedure

### 1. Database logical backup

Use the project's direct Postgres connection string (Supabase Dashboard → Project Settings → Database → Connection string; prefer the session pooler or direct connection for dumps):

```bash
# Full public schema + data (custom format, compressed)
pg_dump "$DATABASE_URL" \
  --schema=public \
  --format=custom \
  --file="ngh-public-$(date +%F).dump"

# Plain SQL (easier to inspect)
pg_dump "$DATABASE_URL" --schema=public --format=plain \
  --file="ngh-public-$(date +%F).sql"
```

With the Supabase CLI:

```bash
npx supabase db dump --db-url "$DATABASE_URL" --schema public -f "ngh-public-$(date +%F).sql"
```

Notes:
- Dumping `public` covers all business data, constraints, functions, triggers, RLS policies and seed/config edits. Schema is also reproducible from `supabase/migrations/` + `supabase/seed.sql`.
- Include `auth.users` if you need to restore staff sign-in accounts without recreating them:
  ```bash
  npx supabase db dump --db-url "$DATABASE_URL" --data-only --schema auth -f "ngh-auth-$(date +%F).sql"
  ```
  Treat this file as highly sensitive. Alternatively, recreate staff accounts with `npm run seed:owner` and Supabase Auth admin after restoring.
- Supabase manages some schemas (`storage`, `auth`, `realtime`, etc.); do not overwrite managed schemas from a partial dump. Restore business objects into a fresh project and create storage buckets via migrations.

### 2. Storage backup

Download all objects in the public `gallery` bucket:

- **Dashboard:** open Supabase Dashboard → Storage → `gallery` and download the files/folder, keeping the same folder/file names.
- **S3 client:** Supabase Storage exposes an S3-compatible endpoint. Create a Storage access key pair (Project Settings → Storage), then sync the `gallery` bucket with any S3 client (for example rclone or AWS CLI) into an encrypted backup folder.

Gallery metadata (`gallery_items` rows with `storage_path` / `image_url`) is included in the database backup. Keep bucket objects and database backups from the same date together so restored paths still resolve.

### 3. Offline copy and retention

- Store encrypted backups in at least two places (e.g. encrypted cloud drive owned by the hub + offline encrypted drive).
- Suggested retention: 7 daily, 4 weekly, 6 monthly. Delete old copies securely.
- Record the backup date, contents, checksum and who holds it in a simple log.
- Test a restore at least once before handover and then quarterly (see below).

### 4. Automated backup option (free-tier friendly)

- If Supabase Dashboard scheduled backups are available on your plan, confirm they are enabled and verify the retention window.
- Alternatively, add a GitHub Actions scheduled workflow on a private repo that runs `pg_dump` with `DATABASE_URL` stored as an encrypted repository secret, encrypts the output, and uploads to storage you control. Restrict access to the workflow and rotate credentials periodically.

---

## Restore procedure

### Scenario A — Restore into a fresh Supabase project (recommended full restore)

1. Create a new Supabase project and note the new URL, anon key and service-role key.
2. Apply the migration files from this repo in order (or restore the schema portion of your dump):
   ```bash
   # Fresh project: apply tracked migrations
   npx supabase link --project-ref <new-ref>
   npx supabase db push
   ```
   If you are restoring a full logical dump that already contains schema/RLS/functions, restore the dump into an empty `public` schema instead of applying migrations, or restore data-only into the migrated schema:
   ```bash
   psql "$NEW_DATABASE_URL" --single-transaction -f ngh-public-schema.sql
   # If you applied migrations first, restore data only:
   # pg_restore --data-only --disable-triggers -d "$NEW_DATABASE_URL" ngh-public.dump
   ```
   Restoring with `--single-transaction` avoids half-applied state. If triggers interfere, restore schema first, then data, then re-run any needed grant scripts (the migrations include grants).
3. Recreate the `gallery` bucket (migration `000500_storage.sql` does this if schema was applied). Upload the backed-up gallery objects using the same object names/paths stored in `gallery_items`.
4. Recreate staff accounts:
   - Preferred: `npm run seed:owner` with the new project's service-role key to create the owner, then recreate staff users in **Admin → Staff**.
   - Or restore the `auth.users` data dump and ensure each user has a `profiles` row (the backup of `public.profiles` contains roles/active flags).
5. Update Cloudflare Pages environment variables to the new project:
   - Build-time: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Runtime secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - Verify `TURNSTILE_SECRET_KEY`, `ENVIRONMENT=production`, and that `DEV_BYPASS_CAPTCHA` is not set.
6. Trigger a new Cloudflare Pages deployment (build-time Vite values change requires a rebuild).
7. Recreate any scheduled maintenance job (pg_cron or GitHub Actions) pointing at the new project.
8. Run the verification checklist below before announcing service restoration. Keep the old project read-only/frozen until fully verified.

### Scenario B — Accidental data change or deletion in production

1. Check **Admin → Audit logs** first: most configuration tables and profile changes are audit-triggered, and bookings retain status history/resources/payments. Many issues can be corrected in the admin UI.
2. If a customer/booking record was lost or corrupted and you have a recent backup:
   - Restore the backup into a temporary Supabase project (never restore directly over production).
   - Extract only the affected rows/tables and re-insert them into production via SQL editor/service role with a transaction and verification queries.
3. For broad corruption, follow Scenario A into a new project and switch over.
4. Document what happened, the recovery point, and any manual adjustments in the handover log.

### Scenario C — Lost or compromised credentials

| Credential | Action |
| --- | --- |
| Owner/staff password | Owner signs in → Admin → Staff → reset password (owner can reset any account), or run `npm run seed:owner -- --email ... --password ...` for the owner account. Disable compromised staff immediately (Admin → Staff → inactive). |
| Service-role key | Supabase Dashboard → API → rotate/regenerate service role key/JWT secret; update Cloudflare Pages runtime secret and local `.dev.vars`; trigger redeploy; update any CI/cron secrets. |
| Anon key | Supabase Dashboard → API → rotate anon key if abused; update `VITE_SUPABASE_ANON_KEY` and redeploy (RLS still protects data). |
| Turnstile keys | Roll/rotate widget keys in Cloudflare; update `VITE_TURNSTILE_SITE_KEY` (rebuild) and `TURNSTILE_SECRET_KEY` (runtime secret). |
| Cloudflare/GitHub/Supabase account access | Follow each provider's account recovery, enable 2FA, review active sessions/API tokens, remove unknown collaborators. |

### Scenario D — Cloudflare Pages outage or bad deployment

- Use Cloudflare Pages → Deployments → Rollback to a previous known-good deployment.
- If the Pages project itself is lost, reconnect the GitHub repo to a new Pages project using the documented build settings and environment variables (`docs/DEPLOYMENT.md`). Data remains safe in Supabase.

---

## Restore verification checklist

After any restore or project switch:

- [ ] `GET /api/health` succeeds on the production domain.
- [ ] Public site shows the hub's real settings, contact details, zones, plans and gallery images.
- [ ] Owner and a test staff account can sign in; inactive staff stay blocked.
- [ ] A test booking succeeds end-to-end and allocates equipment; test cancellation releases the slot.
- [ ] Recent bookings, memberships with balances/expiry, payments and pending UPI verifications are present and totals look right.
- [ ] RLS spot check: using the anon key, sensitive tables (`customers`, `bookings`, `payments`, `profiles`, `audit_logs`) return no rows.
- [ ] Turnstile is active (no dev bypass) and `/api/contact` requires a valid token.
- [ ] Scheduled expiry maintenance runs successfully; test the Dashboard "Run expiry check".
- [ ] Gallery images load from Storage.
- [ ] Update `docs/HANDOVER_CHECKLIST.md` / recovery log with the restore date and backup used.

---

## Recovery expectations (RPO/RTO)

- **RPO (data loss tolerance):** depends on your backup schedule — with daily exports, up to 24 hours; with provider PITR (if included on your plan), near the minute of failure.
- **RTO (time to restore):** typically 30–90 minutes to create a new Supabase project, restore data, recreate storage, update Cloudflare env vars and redeploy, plus verification time.
- Keep contact details for the hub owner, Supabase/Cloudflare account holders, and domain registrar accessible offline so recovery does not depend on the systems being restored.
