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
  ('upi_verify_hold_minutes', '1440'::jsonb),
  ('hold_minutes', '30'::jsonb),
  ('slot_interval_minutes', '30'::jsonb),
  ('max_advance_days', '14'::jsonb),
  ('min_notice_minutes', '15'::jsonb),
  ('cancellation_notice_hours', '2'::jsonb)
on conflict (key) do nothing;

insert into site_content (key, value) values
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
      jsonb_build_object('heading', 'Information we collect', 'body', 'When you book a session, enquire about membership or contact us, we collect the details you provide such as your name, mobile number, optional email address and booking preferences. Membership records include your plan, balance and session history.'),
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
