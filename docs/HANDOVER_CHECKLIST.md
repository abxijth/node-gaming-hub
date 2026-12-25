# Ownership & Account Handover Checklist

Use this checklist whenever the hub changes hands, the technical maintainer changes, or key accounts/secrets are rotated. Complete every item and record who holds each asset. Keep a signed/dated copy with the business records.

> Never send passwords, service-role keys or recovery codes in the same message/channel as the account email. Use a password manager or in-person/secure transfer, and rotate secrets after transfer so previous holders lose access.

---

## 1. Accounts and ownership

| Asset | Where | Handover actions | Done | New holder |
| --- | --- | --- | --- | --- |
| **GitHub repository** | github.com/abxijth/node-gaming-hub (or current repo) | Transfer repository to the hub's GitHub account/organization, or add new owner and remove old collaborators. Verify branch protection, Actions secrets and deploy keys. Rotate any personal access tokens. | [ ] | |
| **Domain name** | Domain registrar | Transfer registrar account or domain; update registrant/admin/technical contacts; ensure auto-renew and 2FA; transfer DNS management or update nameservers to the hub's Cloudflare account. | [ ] | |
| **Cloudflare account** | dash.cloudflare.com | Add new owner to the Cloudflare account; transfer Pages project/zone or account ownership; remove old users/tokens. Verify Pages project env vars and Turnstile widgets are in the right account. Rotate API tokens. | [ ] | |
| **Cloudflare Pages project** | Workers & Pages → project | Transfer/confirm project access; verify connected GitHub repo, build settings (`npm run build`, output `dist`), production branch and custom domain. | [ ] | |
| **Cloudflare Turnstile** | Turnstile dashboard | Transfer/confirm widget ownership; confirm site key + secret key are stored in password manager; update Cloudflare Pages env vars and rebuild if keys changed. | [ ] | |
| **Supabase organization/project** | supabase.com | Transfer project to the hub's Supabase organization or transfer org ownership; add new owner, remove old members. Verify billing/usage alerts owner. | [ ] | |
| **Supabase API keys** | Project Settings → API | Store URL, anon key and service-role key in password manager. Rotate service-role and JWT secrets during handover if anyone outside the new team ever had access; update Cloudflare Pages secrets + local `.dev.vars` + CI/cron secrets; redeploy. | [ ] | |
| **Supabase Auth** | Authentication settings | Confirm Site URL / redirect URLs point to the live domain; confirm public sign-ups remain disabled; review users and remove old/unused accounts. | [ ] | |
| **Business phone / WhatsApp** | Existing provider | Transfer number/account ownership; update `phone` and `whatsapp_number` in **Admin → Hours & settings**. | [ ] | |
| **Business email** | Email provider | Transfer mailbox/domain DNS (SPF/DKIM/DMARC); update `email` in settings. | [ ] | |
| **Instagram / social links** | Social platforms | Transfer/update account access; update `instagram_url` in settings. | [ ] | |
| **UPI ID / bank account** | UPI app / bank | Update `upi_id` and the actual account-holder `upi_name` in **Admin → Hours & settings**; test a small payment and verify it manually. Resolve outstanding references to the old ID; confirm bank/UPI alerts reach the new owner. Check account limits and business-use rules with the bank/CA. | [ ] | |
| **Password manager / 2FA recovery** | Password manager | Share the vault or transfer all credentials securely; ensure 2FA devices/recovery codes are held by the new owner; remove old phone numbers/authenticators. | [ ] | |

---

## 2. Application accounts & data

- [ ] Owner account created/confirmed for the new owner (`npm run seed:owner -- --email ... --password ... --name ...` or existing login verified).
- [ ] Previous owner's admin account deactivated or removed from **Admin → Staff** (if ownership changed) and active owner count is at least 1.
- [ ] Staff accounts reviewed: active employees kept, leavers deactivated; roles correct (only trusted people have `owner`).
- [ ] All staff passwords reset if there is any doubt about prior sharing.
- [ ] **Admin → Hours & settings** reviewed: business name, phone, WhatsApp, email, address, map URL, Instagram, UPI ID/name, hold minutes, slot interval, advance days, minimum notice, cancellation notice hours.
- [ ] **Admin → Zones & resources** reviewed: zones, resources/stations, prices/durations, active states match the real venue.
- [ ] **Admin → Pricing & offers** reviewed: plans, prices, promotions and Happy Hours/group offers reflect the current business rules.
- [ ] **Admin → Hours & settings** opening hours and any upcoming holiday/closure entries are correct.
- [ ] **Admin → Website content** reviewed: hero, FAQs, Privacy policy and Booking terms updated with the new business/legal details and date.
- [ ] **Admin → Gallery** and **Admin → Events** reviewed (old/irrelevant content removed; published items correct).
- [ ] Existing bookings, pending holds, memberships/balances, pending UPI verifications and unpaid balances reviewed and reconciled with the new owner.
- [ ] Audit logs reviewed for recent suspicious activity.

---

## 3. Environment, deployment and secrets

- [ ] Cloudflare Pages **Production** env vars verified:
  - [ ] `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY` (build-time)
  - [ ] `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TURNSTILE_SECRET_KEY`, `ENVIRONMENT=production` (runtime)
  - [ ] `DEV_BYPASS_CAPTCHA` is **not** set to `true` in production.
- [ ] Preview environment has separate/appropriate Turnstile config (or is disabled if not used); preview never uses production service-role key if avoidable.
- [ ] Local `.env.local` / `.dev.vars` files on old machines deleted; `.gitignore` confirmed excluding them.
- [ ] New technical maintainer given access to repo, Supabase project, Cloudflare Pages and deployment/runbook docs.
- [ ] CI/CD or scheduled maintenance jobs (pg_cron / GitHub Actions expiry sweep) updated to new project/credentials if rotated.
- [ ] Previous maintainer's access revoked across GitHub, Cloudflare, Supabase, domain registrar, email and any password manager.

---

## 4. Backups & recovery readiness

- [ ] Database backup taken immediately before handover and stored encrypted offline by the new owner (`docs/BACKUP_AND_RECOVERY.md`).
- [ ] Gallery bucket objects backed up alongside database metadata.
- [ ] Restore drill completed or reviewed within the last quarter; at least one person knows how to restore into a new Supabase project and switch Cloudflare env vars.
- [ ] Backup retention schedule and accountable person documented.
- [ ] Recovery contacts stored offline (domain registrar, Supabase, Cloudflare, business bank/UPI, technical maintainer).
- [ ] Billing/usage alerts configured on Cloudflare/Supabase/domain registrar; free-tier limits understood.

---

## 5. Final verification before sign-off

- [ ] `npm run typecheck`, `npm test`, `npm run test:db` and `npm run test:e2e` pass in the handed-over repo (or latest CI run is green).
- [ ] Live production URL loads `/`, `/zones`, `/membership`, `/booking`, `/contact`, `/privacy`, `/terms` with correct data.
- [ ] `GET /api/health` returns OK.
- [ ] New owner can sign in at `/admin/login`, see Dashboard data and run **Run expiry check**.
- [ ] Staff test account can operate but cannot access owner-only pages/nav items.
- [ ] Test booking on mobile completes end-to-end (and is cancelled cleanly after testing).
- [ ] Turnstile is live (not bypass) and production errors are visible in logs/notifications to the new maintainer.
- [ ] Contact page, footer, WhatsApp link and UPI ID show the new owner's real details.
- [ ] Privacy policy and Booking terms reflect the new ownership/refund rules.
- [ ] Old owner/staff logins, old UPI ID and old contact details are no longer active.

---

## Sign-off

| Role | Name | Date | Signature / confirmation |
| --- | --- | --- | --- |
| Outgoing owner / maintainer | | | |
| Incoming owner | | | |
| Incoming technical maintainer (if any) | | | |

Notes / follow-up items:

```
-
```
