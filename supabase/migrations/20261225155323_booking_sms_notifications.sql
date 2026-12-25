-- Record consent and the notification intent in the same transaction as the booking.
-- No client or staff role may read phone numbers from this service-only outbox.
create table booking_sms_notifications (
  booking_id uuid primary key references bookings(id) on delete cascade,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  payment_method text not null check (payment_method in ('pay_at_venue', 'upi')),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'accepted', 'failed')),
  provider_message_id text,
  failure_code text,
  consented_at timestamptz not null default now(),
  attempted_at timestamptz,
  accepted_at timestamptz
);
alter table booking_sms_notifications enable row level security;
revoke all on booking_sms_notifications from public, anon, authenticated;
grant select, update on booking_sms_notifications to service_role;

create or replace function create_online_booking(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_booking bookings%rowtype;
begin
  v_id := create_booking_internal(p_payload, 'online', 'pending', false);
  select * into v_booking from bookings where id = v_id;
  -- The payment method comes from the database, not from a spoofable SMS parameter.
  if p_payload->>'sms_opt_in' = 'true'
     and v_booking.source = 'online'
     and v_booking.payment_method in ('pay_at_venue', 'upi') then
    insert into booking_sms_notifications(booking_id, phone, payment_method)
    values (v_id, v_booking.customer_phone, v_booking.payment_method)
    on conflict (booking_id) do nothing;
  end if;
  return booking_to_json(v_id, false);
end;
$$;
