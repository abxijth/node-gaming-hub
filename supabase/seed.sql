-- ============================================================================
-- Configurable seed data for Node Gaming Hub (derived from the original prototype).
-- Safe to re-run: existing rows are left untouched so owner edits are preserved.
-- Contact details and UPI ID are intentionally blank — set them in Admin → Hours & Settings.
-- ============================================================================

insert into settings (key, value) values
  ('business_name', '"Node Gaming Hub"'::jsonb),
  ('timezone', '"Asia/Kolkata"'::jsonb),
  ('phone', '""'::jsonb),
  ('whatsapp_number', '""'::jsonb),
  ('email', '""'::jsonb),
  ('address', '""'::jsonb),
  ('map_url', '""'::jsonb),
  ('instagram_url', '""'::jsonb),
  ('upi_id', '""'::jsonb),
  ('upi_name', '"Node Gaming Hub"'::jsonb),
  ('hold_minutes', '30'::jsonb),
  ('slot_interval_minutes', '30'::jsonb),
  ('max_advance_days', '14'::jsonb),
  ('min_notice_minutes', '15'::jsonb),
  ('cancellation_notice_hours', '2'::jsonb)
on conflict (key) do nothing;

insert into site_content (key, value) values
  ('hero', jsonb_build_object(
    'eyebrow', 'PC • Console • VR',
    'title_line1', 'Enter the',
    'title_line2', 'Node.',
    'subtitle', 'Your squad''s home ground for high-refresh PC gaming, console couch battles and VR sessions. Lock in a slot, bring your friends and play until midnight.',
    'primary_cta', 'Book a slot',
    'secondary_cta', 'Explore memberships',
    'highlights', jsonb_build_array('PC Arena', 'Console Lounge', 'VR Zone', 'Tournaments')
  )),
  ('home', jsonb_build_object(
    'zones_eyebrow', 'Choose your zone',
    'zones_title', 'Three zones. Zero lag.',
    'zones_subtitle', 'Pick the setup that fits your squad. Every zone is booked by real equipment, so your slot is held just for you.',
    'how_eyebrow', 'How it works',
    'how_title', 'From booking to game over in three steps',
    'how_steps', jsonb_build_array(
      jsonb_build_object('title', 'Pick your zone & time', 'body', 'Choose a zone, squad size, session length and an available start time. You will only see slots with free equipment.'),
      jsonb_build_object('title', 'Confirm your details', 'body', 'Book as a guest with your name and mobile number. Use a membership code if you have prepaid hours.'),
      jsonb_build_object('title', 'Show up & play', 'body', 'We hold your reservation while our team confirms it. Pay at the venue or via UPI, then check in at the desk.')
    ),
    'membership_eyebrow', 'Membership',
    'membership_title', 'Level up your hours',
    'membership_subtitle', 'Prepaid gaming hours valid across all zones. Use them any time during your plan validity.',
    'events_eyebrow', 'Events & tournaments',
    'events_title', 'Compete. Squad up. Win.',
    'events_subtitle', 'Tournaments, community nights and special offers at the hub.',
    'faq_eyebrow', 'Good to know',
    'faq_title', 'Common questions',
    'cta_title', 'Ready to lock in your slot?',
    'cta_subtitle', 'Book online in under a minute. No account needed.'
  )),
  ('faq', jsonb_build_array(
    jsonb_build_object('question', 'How do I book a slot?', 'answer', 'Use the Book a slot page. Choose your zone, number of players, session length, date and an available time, then enter your name and mobile number. You will receive a booking reference and our team will confirm it.'),
    jsonb_build_object('question', 'Do I need an account to book?', 'answer', 'No. Bookings are guest-friendly and only require your name and mobile number so we can confirm your visit.'),
    jsonb_build_object('question', 'What happens to unused membership hours?', 'answer', 'Membership hours are valid for the validity period of your plan from activation (or renewal). Unused hours expire when the plan expires, so pick the plan that fits how often you visit.'),
    jsonb_build_object('question', 'Can I split my hours across days?', 'answer', 'Yes. Visit on different days and use your hours across any zone. Hours are deducted once per session, based on the session length you booked.'),
    jsonb_build_object('question', 'Can two people share a membership?', 'answer', 'Memberships are individual and linked to the registered mobile number and member code. Friends can each take a plan and play side by side.'),
    jsonb_build_object('question', 'How do I pay?', 'answer', 'You can pay at the venue or pay directly via UPI. UPI payments are verified manually by our team, so please keep your transaction reference handy.'),
    jsonb_build_object('question', 'Can I cancel or reschedule?', 'answer', 'Yes, subject to the booking terms. Contact the hub as early as possible with your booking reference and our team will help you reschedule or cancel.')
  )),
  ('privacy_policy', jsonb_build_object(
    'updated_on', '2026-01-01',
    'sections', jsonb_build_array(
      jsonb_build_object('heading', 'Information we collect', 'body', 'When you book a session, register for an event, enquire about membership or contact us, we collect the details you provide such as your name, mobile number, optional email address and booking preferences. Membership records include your plan, balance and session history.'),
      jsonb_build_object('heading', 'How we use your information', 'body', 'We use your information to manage reservations, confirm and remind you about bookings, maintain membership balances, process payments recorded at the venue or verified manually, and respond to enquiries. We do not sell your personal information.'),
      jsonb_build_object('heading', 'Payments', 'body', 'We do not store card numbers or UPI credentials. Direct UPI payments are verified manually against the transaction reference you provide.'),
      jsonb_build_object('heading', 'Data storage and security', 'body', 'Your information is stored in a managed database with access controls. Only authorised staff at the hub can view booking and customer records.'),
      jsonb_build_object('heading', 'Your choices', 'body', 'You can ask us to correct or delete your contact details by reaching out using the contact details on this website. Booking and payment records may be retained where required for accounting and dispute resolution.'),
      jsonb_build_object('heading', 'Contact', 'body', 'For privacy questions, please contact the hub using the contact details listed on the Contact page.')
    )
  )),
  ('booking_terms', jsonb_build_object(
    'updated_on', '2026-01-01',
    'sections', jsonb_build_array(
      jsonb_build_object('heading', 'Reservations', 'body', 'Online bookings are requests held for a limited time until confirmed by our team. Your slot is reserved against specific equipment for the selected date and time. Please arrive on time; sessions start at the booked time and end at the scheduled end time.'),
      jsonb_build_object('heading', 'Payment', 'body', 'You may pay at the venue or directly via UPI. Where you pay via UPI, your booking remains pending until our team manually verifies the payment. Entry is subject to confirmation.'),
      jsonb_build_object('heading', 'Memberships', 'body', 'Membership hours are credited in minutes, are valid for the plan validity period and are deducted once per completed session based on the booked session length. Memberships are personal and may be used only with the registered mobile number and member code.'),
      jsonb_build_object('heading', 'Cancellations and rescheduling', 'body', 'Pending and confirmed bookings can be cancelled or rescheduled by contacting the hub. Please give us as much notice as possible so the equipment can be offered to other players. Refunds for verified UPI payments are handled manually at the hub.'),
      jsonb_build_object('heading', 'No-shows and late arrival', 'body', 'If you do not arrive within a reasonable time after your session start, the booking may be marked as a no-show and the equipment released. Membership minutes may still be deducted for no-shows at the discretion of the hub.'),
      jsonb_build_object('heading', 'Conduct and equipment', 'body', 'Please treat equipment with care. Customers are responsible for damage caused by misuse. The hub may refuse service or cancel a booking for unsafe or disruptive behaviour.'),
      jsonb_build_object('heading', 'Changes to these terms', 'body', 'We may update these terms from time to time. The version published on this page at the time of your booking applies.')
    )
  )),
  ('footer', jsonb_build_object(
    'note', 'PC gaming, console lounge and VR sessions under one roof.'
  ))
on conflict (key) do nothing;

-- Opening hours: Sunday 11:00–24:00, Mon–Fri 17:00–24:00, Saturday 11:00–24:00
insert into opening_hours (day_of_week, is_closed, open_minute, close_minute) values
  (0, false, 660, 1440),
  (1, false, 1020, 1440),
  (2, false, 1020, 1440),
  (3, false, 1020, 1440),
  (4, false, 1020, 1440),
  (5, false, 1020, 1440),
  (6, false, 660, 1440)
on conflict (day_of_week) do nothing;

-- Zones
insert into zones (id, slug, name, tagline, description, equipment, features, accent, min_players, max_players, players_per_resource, sort_order, is_active) values
  (
    '11111111-1111-4111-8111-111111111101', 'pc-arena', 'PC Arena',
    'High-refresh rigs for shooters, battle royale and esports.',
    'Squad up on dedicated gaming PCs built for competitive play. Each player gets their own rig, so bring the whole squad.',
    'Gaming PCs with high-refresh monitors, mechanical keyboards, gaming mice and headsets.',
    '["High-refresh displays", "Gaming peripherals", "Squad seating", "Popular for esports"]'::jsonb,
    'violet', 1, 5, 1, 1, true
  ),
  (
    '11111111-1111-4111-8111-111111111102', 'console-lounge', 'Console Lounge',
    'Couch battles for 2–4 players on the big screen.',
    'Grab the couch and settle it on the big screen. One booking covers a console and its seating for your group.',
    'Current-generation consoles with controllers and a large-screen display.',
    '["Big-screen play", "Up to 4 players per console", "Couch seating", "Great for groups"]'::jsonb,
    'cyan', 2, 4, 4, 2, true
  ),
  (
    '11111111-1111-4111-8111-111111111103', 'vr-zone', 'VR Zone',
    'Step inside the game with an immersive VR session.',
    'Short, intense VR sessions on dedicated headsets. A perfect add-on to your visit or a first taste of VR.',
    'Dedicated VR headsets with tracked controllers and a clear play area.',
    '["Immersive VR", "Staff-assisted setup", "Short sessions", "Great for first-timers"]'::jsonb,
    'magenta', 1, 1, 1, 3, true
  )
on conflict (id) do nothing;

-- Session lengths & prices (paise). Prices are per resource unit for the session.
insert into zone_durations (id, zone_id, minutes, price_paise, label, is_active, sort_order) values
  ('22222222-2222-4222-8222-222222222101', '11111111-1111-4111-8111-111111111101', 60, 10000, '1 hour', true, 1),
  ('22222222-2222-4222-8222-222222222102', '11111111-1111-4111-8111-111111111102', 60, 15000, '1 hour', true, 1),
  ('22222222-2222-4222-8222-222222222103', '11111111-1111-4111-8111-111111111103', 20, 25000, '20 minutes', true, 1)
on conflict (zone_id, minutes) do nothing;

-- Individual gaming resources
insert into resources (zone_id, code, name, description, is_active, sort_order) values
  ('11111111-1111-4111-8111-111111111101', 'PC-01', 'PC Rig 01', 'Gaming PC station', true, 1),
  ('11111111-1111-4111-8111-111111111101', 'PC-02', 'PC Rig 02', 'Gaming PC station', true, 2),
  ('11111111-1111-4111-8111-111111111101', 'PC-03', 'PC Rig 03', 'Gaming PC station', true, 3),
  ('11111111-1111-4111-8111-111111111101', 'PC-04', 'PC Rig 04', 'Gaming PC station', true, 4),
  ('11111111-1111-4111-8111-111111111101', 'PC-05', 'PC Rig 05', 'Gaming PC station', true, 5),
  ('11111111-1111-4111-8111-111111111102', 'CONSOLE-01', 'Console 01', 'Console lounge setup', true, 1),
  ('11111111-1111-4111-8111-111111111102', 'CONSOLE-02', 'Console 02', 'Console lounge setup', true, 2),
  ('11111111-1111-4111-8111-111111111103', 'VR-01', 'VR Headset 01', 'VR play station', true, 1),
  ('11111111-1111-4111-8111-111111111103', 'VR-02', 'VR Headset 02', 'VR play station', true, 2)
on conflict (zone_id, code) do nothing;

-- Membership plans
insert into plans (id, slug, name, description, price_paise, minutes, validity_days, features, is_popular, is_active, sort_order) values
  (
    '33333333-3333-4333-8333-333333333101', 'starter', 'Starter',
    'A great way to start gaming with prepaid hours.',
    100000, 1200, 30,
    '["All gaming zones", "Use across any session", "Member priority seating"]'::jsonb,
    false, true, 1
  ),
  (
    '33333333-3333-4333-8333-333333333102', 'pro', 'Pro',
    'Our most popular plan for regular players.',
    200000, 3000, 30,
    '["All gaming zones", "Use across any session", "Member priority seating"]'::jsonb,
    true, true, 2
  ),
  (
    '33333333-3333-4333-8333-333333333103', 'elite', 'Elite',
    'Maximum hours for the true regulars.',
    400000, 7200, 30,
    '["All gaming zones", "Use across any session", "Member priority seating"]'::jsonb,
    false, true, 3
  )
on conflict (id) do nothing;

-- Promotions: happy hours (Mon–Fri 5–7 PM, 10% off) and squad discounts
insert into promotions (id, name, description, discount_type, discount_value, min_players, days_of_week, start_minute, end_minute, is_active, sort_order) values
  (
    '44444444-4444-4444-8444-444444444101', 'Happy Hours', '10% off sessions starting between 5 PM and 7 PM, Monday to Friday.',
    'percent', 10, 1, array[1,2,3,4,5]::smallint[], 1020, 1140, true, 1
  ),
  (
    '44444444-4444-4444-8444-444444444102', 'Squad of 8+', '10% off when your group has 8 or more players.',
    'percent', 10, 8, null, null, null, true, 2
  ),
  (
    '44444444-4444-4444-8444-444444444103', 'Squad of 12+', '15% off when your group has 12 or more players.',
    'percent', 15, 12, null, null, null, true, 3
  )
on conflict (id) do nothing;
