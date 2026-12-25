# Owner Guide — Node Gaming Hub Admin

This guide is written for the hub owner (no coding knowledge needed). Everything marked **Owner only** is hidden from staff accounts and blocked on the server.

---

## 1. Signing in

1. Go to `https://your-website.com/admin/login`.
2. Enter your owner email and password.
3. If you forget your password, ask your technical contact to run the owner seed script for your email with a new password (or reset it from **Staff** using another owner account).

Tips:
- Never share the owner login. Create individual **Staff** accounts for team members instead — that way audit logs show who did what.
- Staff can be deactivated instantly from **Staff** if someone leaves.

---

## 2. The Dashboard

The Dashboard is your daily starting point:

- **Sessions today** — how many bookings start today and how many still await confirmation.
- **Collected today** — verified payments recorded today.
- **Payments to verify** — customer-submitted UPI references waiting for you to check them manually.
- **Upcoming (36 hrs)** — pending, confirmed and in-progress bookings coming up.
- **Active memberships** — memberships not yet expired.
- **Run expiry check** — releases expired pending holds and marks expired memberships. Run it whenever you open the hub (an automated job also runs it).

**Daily routine**
1. Open Dashboard, check **Payments to verify** and **Upcoming sessions**.
2. Confirm today's pending bookings in **Bookings** (customers receive a pending hold until confirmed; confirming gives them certainty).
3. As customers arrive, check them in. When they finish, mark completed.
4. Record any pay-at-venue payments and verify genuine UPI references (see Payments below).

---

## 3. Bookings

Go to **Bookings**. You can search by reference, name, phone or zone and filter by status. Tabs/views let you focus on upcoming sessions or all history.

### Booking statuses and what to do
| Status | Meaning | What you can do |
| --- | --- | --- |
| **Pending** | Online request held for a limited time (default 30 min) until confirmed or it expires. | **Confirm** or **Cancel**. |
| **Confirmed** | Slot is locked and equipment allocated. | **Check in** when the customer arrives, **Complete** (e.g. if they finish without separate check-in), **Cancel**, **No-show**, or **Reschedule**. |
| **Checked in** | Customer is playing. | **Complete** when finished. |
| **Completed** | Session finished. Membership minutes (if any) deducted at check-in/completion. | Finished. |
| **Cancelled** | You cancelled it; slot and equipment are released. | Finished (can be viewed in history). |
| **Expired** | Pending hold ran out before confirmation; equipment released. | Customer can rebook. |
| **No-show** | Customer did not arrive. | Finished. |

### Common tasks
- **Confirm a booking:** open the booking row → detail → **Confirm & open WhatsApp**. The booking is confirmed first, then a prefilled message with its reference opens for the customer's number. **Press Send in WhatsApp** yourself; opening the chat does not send anything. If confirmation fails, no message opens. If the browser blocks the popup, use the WhatsApp button in the confirmed booking detail. The customer also sees updated status on the success page.
- **Walk-in:** click **New walk-in** (or from Bookings) → choose zone, duration, players, start time and customer details → creates a **confirmed** booking and allocates equipment immediately.
- **Reschedule:** open the booking → Reschedule → choose a new date/time from available slots → confirm. The system frees the old equipment and allocates new equipment atomically.
- **Cancel:** open the booking → Cancel (a reason can be recorded). Check the hub's cancellation/refund terms for any payment refunds.
- **Check-in with membership:** for a booking paid by membership code, checking it in (or completing directly from confirmed) deducts the session length in minutes from the member's balance. If the code could not be validated at booking, you can link/verify at the desk; if membership can't be applied, unlink it and record payment instead.
- **WhatsApp customer:** the WhatsApp icon opens a prefilled `wa.me` message to the customer's number. Messages are only sent when you press Send in WhatsApp — the system never sends SMS/WhatsApp automatically. Verifying a **full UPI payment** may confirm a pending booking in the same action; that also opens the confirmed-message draft. Partial payments and expired holds do not open a confirmation message. If your browser blocks popups, use the WhatsApp button on the confirmed booking.

### Calendar
**Calendar** shows bookings by day in IST so you can spot busy periods, closures and gaps at a glance.

---

## 4. Payments

The hub accepts **pay at the venue** or **direct UPI** (when a UPI ID is configured). There is no online payment gateway and no automatic UPI verification.

### At the venue
In the booking detail or **Payments**, record a payment: amount, method (cash/card/UPI/other), optional reference and note. The booking's paid amount and balance update automatically. Payments recorded at the desk are marked verified immediately because you took them.

### Direct UPI (manual verification)
1. Customer chooses "Pay via UPI", checks the recipient name and pays the exact amount using the UPI app link, QR or displayed ID; they submit their UTR/reference.
2. The booking shows **Pending verification** and appears in **Dashboard → Payments to verify** and **Payments**. Submitting a UTR extends a pending hold for up to `upi_verify_hold_minutes` (default 1440 minutes), but no later than session start. It never means money arrived.
3. **Open your UPI/bank app and check the credit yourself** against the amount and reference.
4. If the money arrived: **Verify** in Payments (add a note). A fully paid pending booking is confirmed in the same action only if its hold is still active; a partial payment does not confirm it. When the booking is confirmed, a prefilled WhatsApp message opens for the customer — press **Send** in WhatsApp yourself. If popups are blocked, use the WhatsApp button on the booking.
5. If it did not arrive or details are wrong: **Reject** with a reason. A still-pending booking expires and releases its station. If money arrived after a hold expired, reconcile it and arrange a manual refund or a new available booking; never promise the released slot.

**Never mark a UPI payment verified without checking your bank/UPI app.** The system intentionally never auto-verifies customer references.
An active UTR cannot be reused across bookings, even with different letter case. Rejected claims can be submitted on another booking if legitimate. Check the queue frequently; the optional WhatsApp button sends a message only when the customer taps it.

### Refunds
Refunds for verified UPI payments are handled manually by you via your UPI/bank app. Record a note in the booking/payment; the system tracks payments but does not move money.

---

## 5. Memberships

Go to **Memberships**:

- **Plans** (Owner only): edit plan name, price, minutes, validity days, features and active/popular flags. Seeded plans: Starter ₹1,000 / 20 hrs, Pro ₹2,000 / 50 hrs, Elite ₹4,000 / 120 hrs, 30-day validity. Prices/plan changes do not alter already-sold memberships' balances.
- **Activate membership:** choose customer (or enter name/phone), plan, record payment if collected, activate. The system generates a unique member code (e.g. `NGH-ABC123`). Give the code to the customer — they need it plus their registered phone number when booking.
- **Renew:** choose payment method and optional reference/note. Renewal adds the plan's minutes and extends expiry by the plan's validity days, counting from whichever is later: the current expiry date or today. A payment record is created automatically if the plan has a price.
- **Adjust balance:** add or remove minutes with a reason (service recovery, correction, etc.). A transaction record is kept and the balance cannot go below zero.
- **Status:** cancel a membership when needed; cancelled memberships cannot be renewed.
- **Deduction:** minutes are only deducted when a membership booking is checked in or completed — not when it is booked. Session length in minutes is deducted once per session. If the balance is too low at check-in, the system blocks the check-in; you can unlink the membership from the booking and record a normal payment instead.

Membership rules to explain to customers:
- Memberships are personal and linked to the registered mobile number + member code.
- Hours are valid for the plan validity period from activation/renewal; unused minutes expire when the membership expires.
- If a membership has insufficient minutes or is expired, the booking will be declined; ask the customer to renew or pay for the session.

---

## 6. Customers

**Customers** lists people who have booked or bought memberships, with name, phone, email and notes. You can update contact details and notes. Customer data is private to staff and never exposed publicly. Avoid writing sensitive info (like full card/bank numbers) in notes.

---

## 7. Messages & enquiries

- **Messages:** contact-form submissions from the website (name, phone/email, subject, message). Mark as read or closed as you handle them. Reply by phone/WhatsApp/email yourself.
- **Membership enquiries:** enquiries from the Membership page (e.g. "Enquire about Pro") appear under **Memberships → Enquiries** tab. Contact the person to convert; update status as you go and export the list to CSV if needed.

---

## 8. Pricing & offers (Owner only)

Go to **Pricing & offers**:

### Session pricing
- Select a zone, then add/edit session lengths and the price per person.
- **How pricing works:** each booking needs `ceil(players ÷ players_per_resource)` setups. The default catalogue has three PlayStation setups and one sim racing rig. The sim rig is for one driver at a time.
- Add an active session rate before making a setup available for online booking. Existing reservations retain their original price.
- Toggle **Website** off to hide a duration without deleting it. Changes apply to new quotes/bookings immediately; existing bookings keep their pinned price.

### Offers & discounts
- Create promotions: percentage or fixed ₹ off, minimum players, minimum subtotal, optional days-of-week/time window (IST, in minutes from midnight e.g. 17:00 = 1020, 19:00 = 1140), date range and max discount cap.
- **Only the single best applicable promotion is applied automatically; offers never stack.**
- Seeded offers: **Happy Hours** (10% Mon–Fri 5–7 PM start times), **Squad of 8+** (10% for 8+ players), **Squad of 12+** (15% for 12+ players). Adjust or deactivate as needed.
- Toggle Website on/off to activate/deactivate.

### Games and controllers

- **Settings → Games:** Add or edit a game, assign it to a setup and choose **Draft**, **Coming soon**, or **Bookable**. Use Bookable once it is installed on the active stations for that setup. Set Draft to hide an existing listing without changing its bookings.
- **Delete** permanently removes the game and its catalogue rates. Existing bookings keep the saved game title and price; staff can still move them to a different time.
- Type a title in **Find a game** to look it up on Wikidata. Selecting a result checks Wikimedia Commons for reusable artwork and adds the relevant credits. If no artwork is found, use the placeholder or upload a cover you have permission to use.
- **Standard rates** use **Rates & offers**. For custom rates, enter the allowed lengths and leave any others blank. To offer a length only for a specific title, add the length under **Rates & offers**, disable **Include in standard setup rates**, then price it on that game.
- Set the extra-controller price under **Settings → Games**. Two players share one PlayStation and automatically add one controller for the full session. Sim racing is always solo. Membership codes are for solo sessions.

---

## 9. Zones & resources (Owner only)

- **Zones:** edit name, tagline, description, equipment text, features, accent colour, player min/max, players per station, sort order, active state and optional image URL.
- **Resources/stations:** add or rename individual setups (e.g. `CONSOLE-03`, `SIM-01`). Each active station adds real bookable capacity. Deactivate unavailable equipment so it stops being allocated.
- Deleting/deactivating stations does not affect existing bookings, but make sure no future bookings rely on equipment you remove; the system will still keep existing allocations until changed.
- Don't change `players_per_resource` casually: it changes how many stations a booking needs.

---

## 10. Hours, closures & settings (Owner only)

- **Opening hours:** set each weekday's open/close time in IST (minutes from midnight; 1440 = midnight). Example: 17:00 = 1020, 24:00 = 1440. Toggle closed days.
- **Closures / holidays:** add one-off closures (full venue, a zone, or a specific station) with start/end date-time. Availability automatically blocks times overlapping an active closure. Deactivate or delete once past.
- **Settings:** business name, phone, WhatsApp number, email, address, map URL, Instagram URL, **UPI ID** and actual account-holder name, UPI verification hold (up to 1440 minutes), ordinary hold minutes, slot interval, advance booking days, minimum notice before a slot and cancellation notice hours.
- Set your real contact details and UPI ID here after launch — the seed leaves the ID blank on purpose so you don't publish placeholder details. While it is blank, online UPI is hidden. Use a dedicated account if possible, verify a small test payment, and ask your bank/CA about limits and business-use obligations. When the business UPI ID is ready, replace the ID and name in Settings; monitor old-account payments for outstanding bookings.

---

## 11. Website content (Owner only)

Edit the text visitors see:
- Homepage FAQ and legal pages (Privacy policy and Booking terms). Update Contact information under **Hours & settings**.
- Keep **Privacy policy** and **Booking terms** accurate for your business (data collected, payments, cancellations/refunds, memberships, conduct). Save changes and refresh the public site to check.

---

## 12. Staff accounts (Owner only)

- **Staff** lists all accounts. Create an account with full name, email, temporary password and role (`staff` or `owner`). Staff receive an email-confirmed auth account immediately and can sign in at `/admin/login`.
- Edit name/role/active status; reset password. You cannot remove your own owner access or deactivate the last active owner.
- **What staff can do:** Dashboard, Bookings, Calendar, Memberships, Customers, Payments, Messages.
- **What only owners can do:** Zones/resources, pricing & promotions, content, hours/settings, staff, audit logs.
- Deactivate a staff account immediately when someone leaves; their existing session loses access on next request/profile refresh. For password sharing concerns, reset the password and ask them to sign out.

---

## 13. Audit logs & exports (Owner only)

- **Audit logs** record configuration changes, staff changes, bookings/payments/membership actions and other important events with who/when/what. Use it to investigate mistakes or disputes.
- **CSV exports** are available for operational lists (e.g. bookings, customers, memberships, payments). Excel formula injection is neutralised (leading formula characters are prefixed safely). Export only when needed and store files securely — they contain customer data.

---

## 16. Troubleshooting

| Problem | What to do |
| --- | --- |
| Customer says their slot disappeared | Ordinary pending holds expire after `hold_minutes` (default 30 min); a submitted UPI reference extends the hold only up to the verification window/session start. Check Payments and Bookings. If money arrived after expiry, arrange a refund or a new available booking; do not promise the released slot. |
| Slot shows unavailable unexpectedly | Check **Hours & settings** for closures/holidays, opening hours, or inactive resources; check existing bookings in Calendar/Bookings. |
| UPI payment not showing | Customer must submit the UTR on the success page after choosing UPI. Ask them to use their reference + phone at `/booking/success` to load booking and submit it; then verify manually. |
| Membership code not accepted | Confirm the code and the phone number registered on the membership match exactly, membership is active and not expired, and balance covers the session minutes. |
| Can't sign in | Check email/password; ask technical contact to reset via Staff (another owner) or `seed:owner` for the owner account. Ensure account is active and Supabase Auth is reachable. |
| Website shows no data / errors | Supabase may be paused (free tier inactivity) or env vars wrong — contact technical support. Do not change secrets yourself unless documented. |
| WhatsApp button does nothing | Check `whatsapp_number` in Settings (10-digit Indian number with country code handling); ensure pop-up blockers aren't blocking `wa.me` links. |
| Public contact/address wrong | Update **Hours & settings → contact/settings fields**; all pages read from there. |
| Need to undo a pricing/content change | Edit it back in admin; Audit logs show previous values (or ask technical contact to restore from backup for large mistakes). |
| Accidentally cancelled a booking | If equipment is still free, create a new booking/reschedule as appropriate; contact the customer. Use Audit logs/booking history to confirm what happened. |

---

## 17. Security habits for the owner

- Use a unique, long password and enable 2FA on the Supabase, Cloudflare, GitHub and domain registrar accounts.
- Never share the **service-role key** or Cloudflare secrets. No one from the website will ever ask you for them by email/WhatsApp.
- Create individual staff accounts; don't share logins.
- Only access `/admin` on trusted devices; always sign out on shared computers.
- Review **Audit logs** and **Staff** accounts regularly; remove leavers promptly.
- Keep backups current (see `docs/BACKUP_AND_RECOVERY.md`) and store exported CSVs securely.
