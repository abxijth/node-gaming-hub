# Reception workspace rebuild

## Screen review and new structure

| Current screen | Reception decision |
| --- | --- |
| Dashboard | Replace the statistics grid with a live station board, an arrivals list, an attention queue, and verified collections. |
| Bookings | Keep searchable session records and the booking detail actions. Make the same detail available from the station board and schedule; use one walk-in flow. |
| Calendar | Group with Bookings under Sessions. Keep it for planning by station and date, not as the live occupancy view. |
| Memberships | Group under People. Keep activation, renewals, balance changes, and member history; keep plan editing owner-only. |
| Customers | Group under People. Keep contact lookup, updates, and exports. Walk-in entry should not require a trip to this screen. |
| Payments | Separate the verification queue, today's collections, and the historical ledger. Keep verification, refunds, and CSV export. |
| Messages | Keep a separate inbox. Contact enquiries should not compete with arrivals on the station board. |
| Zones & resources | Move under Settings → Equipment. Station identities and availability remain driven by the database. |
| Pricing & offers | Move under Settings → Rates & offers. Reuse server pricing at checkout. |
| Website content | Move under Settings → Website. Keep FAQ and policy editing. |
| Hours & settings | Move under Settings → Hours & rules. Preserve hours, closures, contact and payment settings. |
| Staff | Move under Settings → Staff access. Keep account and role controls. |
| Audit logs | Move under Settings → Audit log. Preserve details and exports. |

One workspace serves both roles. Existing URLs, database policies and owner guards stay in place. The top-level navigation is Reception, Sessions, Payments, People, Inbox and (for owners) Settings.

## Typography and layout

[Carbon's productive typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies) uses fixed headings and compact text for task-focused software. [Shopify Polaris](https://polaris.shopify.com/design/typography/font-and-typescale) pairs Inter with tabular figures for dense admin views, reserving monospace for identifiers. [GOV.UK's table guidance](https://design-system.service.gov.uk/components/table) recommends right-aligned numbers and limiting columns to comparable information.

Use Inter at 14 px for controls and rows, 16 px for section titles, and 24 px for page titles. Use tabular numerals for time and currency, violet for actions and selection, and state colors only for operational meaning. Keep regular spacing and reserve tables for records.

## Implementation and verification

- [x] Review all 13 screenshots, inspect the booking/payment state transitions and permissions, and choose the workspace structure and typography.
- [x] Restructure navigation. The 1280×800 browser check opens all 13 screens, verifies the legacy walk-in deep link, and checks that the pages fit the viewport. Staff cannot open owner-only routes.
- [x] Implement staff-only quoting and atomic checkout. Database tests cover server prices, recovery after repeat submits, contested allocation, missing payment confirmation, and membership deduction on check-in.
- [x] Add the shared walk-in sheet. The browser test enters a customer, confirms payment, sees the rig assignment, starts the session, and ends it from Reception. Future reservations can be left unpaid for collection on arrival.
- [x] Replace the dashboard with the four-station board, countdowns, arrivals, attention queues, and daily verified collections. A checked-in session remains occupied after its scheduled end until staff ends it.
- [x] Connect the Calendar and Reception to the same booking detail; add customer-to-record links, direct payment review, server-side booking search, payment history and exports, and the grouped settings screens.
- [x] Verify the production build, 68 unit/database tests and 15 browser tests. Browser tests use local fixtures; database tests run the migrations in embedded PostgreSQL.

Daily collections count payments currently verified on the selected IST business date, using verification time. Refunded entries remain in History; marking a refund in the workspace records it and does not send money.

Apply the Supabase migrations, including `20260101000700_reception_checkout.sql` and `20260101000800_reception_overview.sql`, before deploying the workspace frontend. Production data was not modified during local verification.
