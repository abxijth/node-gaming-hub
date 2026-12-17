-- ============================================================================
-- Booking engine: atomic creation, allocation, transitions, reschedule, payments
-- ============================================================================

-- Allocate physical resources for a booking. Must run inside a transaction.
create or replace function allocate_booking_resources(
  p_booking_id uuid,
  p_zone_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_units integer
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_range tstzrange := tstzrange(p_starts_at, p_ends_at, '[)');
  v_resource uuid;
  v_i integer;
begin
  for v_i in 1..p_units loop
    select r.id into v_resource
    from resources r
    where r.zone_id = p_zone_id and r.is_active
      and not exists (
        select 1 from booking_resources br
        where br.resource_id = r.id and br.is_active and br.time_range && v_range
      )
      and not exists (
        select 1 from closures c
        where c.is_active and c.time_range && v_range
          and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = p_zone_id)))
      )
    order by r.sort_order, r.code
    limit 1;

    if v_resource is null then
      raise exception 'SLOT_UNAVAILABLE';
    end if;

    begin
      insert into booking_resources(booking_id, resource_id, time_range, is_active)
      values (p_booking_id, v_resource, v_range, true);
    exception when exclusion_violation then
      raise exception 'SLOT_UNAVAILABLE';
    end;
  end loop;
end;
$$;

create or replace function recalc_booking_payment(p_booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_paid integer;
  v_pending boolean;
  v_refunded boolean;
  v_booking bookings%rowtype;
  v_status text;
begin
  select coalesce(sum(amount_paise), 0) into v_paid
  from payments where booking_id = p_booking_id and status = 'verified';

  select exists(select 1 from payments where booking_id = p_booking_id and status = 'pending_verification') into v_pending;
  select exists(select 1 from payments where booking_id = p_booking_id and status = 'refunded') into v_refunded;

  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;

  v_status := case
    when v_booking.membership_deducted then 'paid'
    when v_booking.total_paise = 0 then 'paid'
    when v_paid >= v_booking.total_paise then 'paid'
    when v_paid > 0 then 'partial'
    when v_pending then 'pending_verification'
    when v_refunded then 'refunded'
    else 'unpaid'
  end;

  update bookings
    set amount_paid_paise = v_paid,
        payment_status = v_status
    where id = p_booking_id;
end;
$$;

create or replace function record_payment_internal(
  p_booking_id uuid,
  p_amount_paise integer,
  p_method text,
  p_reference text default null,
  p_notes text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
  v_payment_id uuid;
  v_actor uuid := auth.uid();
  v_method text := lower(coalesce(p_method, ''));
begin
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'INVALID_PAYMENT'; end if;
  if v_method not in ('upi', 'cash', 'card', 'other') then raise exception 'INVALID_PAYMENT'; end if;

  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status in ('cancelled', 'expired') then raise exception 'INVALID_PAYMENT'; end if;

  insert into payments(booking_id, customer_id, amount_paise, method, reference, status, notes, recorded_by, verified_by, verified_at)
  values (
    p_booking_id, v_booking.customer_id, p_amount_paise, v_method,
    nullif(left(trim(coalesce(p_reference, '')), 120), ''),
    'verified',
    nullif(left(trim(coalesce(p_notes, '')), 500), ''),
    v_actor, v_actor, now()
  )
  returning id into v_payment_id;

  perform recalc_booking_payment(p_booking_id);
  return v_payment_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal atomic booking creation (used by public + admin RPCs)
-- ---------------------------------------------------------------------------
create or replace function create_booking_internal(
  p_payload jsonb,
  p_source text,
  p_initial_status text,
  p_allow_unaligned boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_zone_id uuid;
  v_duration_id uuid;
  v_players integer;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_zone zones%rowtype;
  v_zd zone_durations%rowtype;
  v_name text;
  v_phone text;
  v_email text;
  v_notes text;
  v_membership_code text;
  v_payment_method text;
  v_customer_id uuid;
  v_booking_id uuid;
  v_quote jsonb;
  v_member memberships%rowtype;
  v_member_id uuid;
  v_member_minutes integer := 0;
  v_units integer;
  v_hold integer;
  v_idem text;
  v_existing bookings%rowtype;
  v_actor uuid := auth.uid();
  v_subtotal integer;
  v_discount integer;
  v_total integer;
  v_today date;
  v_hold_until timestamptz;
  v_upi_ref text;
  v_upi_payment_id uuid;
begin
  v_idem := nullif(left(trim(coalesce(p_payload->>'idempotency_key', '')), 100), '');
  v_zone_id := (p_payload->>'zone_id')::uuid;

  if v_idem is not null then
    select * into v_existing from bookings where idempotency_key = v_idem;
    if found then
      if p_source = 'online' and v_existing.customer_phone is distinct from normalize_phone(p_payload->>'phone') then
        raise exception 'INVALID_INPUT';
      end if;
      return v_existing.id;
    end if;
  end if;

  -- Serialise all booking writes per zone. The GiST exclusion constraint remains
  -- the final safety net against double bookings.
  perform pg_advisory_xact_lock(hashtextextended('booking_zone:' || v_zone_id::text, 0));
  perform expire_pending_bookings();

  select * into v_zone from zones where id = v_zone_id and is_active;
  if not found then raise exception 'ZONE_NOT_FOUND'; end if;

  v_duration_id := (p_payload->>'duration_id')::uuid;
  select * into v_zd from zone_durations
  where id = v_duration_id and zone_id = v_zone_id and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  v_players := (p_payload->>'players')::integer;
  v_starts_at := (p_payload->>'starts_at')::timestamptz;
  if v_players is null or v_starts_at is null then raise exception 'INVALID_INPUT'; end if;
  if v_players < v_zone.min_players or v_players > v_zone.max_players then
    raise exception 'INVALID_PLAYERS';
  end if;

  v_ends_at := v_starts_at + make_interval(mins => v_zd.minutes);

  v_name := nullif(left(trim(coalesce(p_payload->>'name', p_payload->>'customer_name', '')), 120), '');
  if v_name is null then
    if p_source = 'online' then raise exception 'INVALID_INPUT'; end if;
    v_name := 'Walk-in';
  end if;

  v_phone := nullif(trim(coalesce(p_payload->>'phone', p_payload->>'customer_phone', '')), '');
  if v_phone is not null then
    v_phone := require_phone(v_phone);
  elsif p_source = 'online' then
    raise exception 'INVALID_PHONE';
  end if;

  v_email := nullif(left(trim(coalesce(p_payload->>'email', p_payload->>'customer_email', '')), 200), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_INPUT';
  end if;

  v_notes := nullif(left(trim(coalesce(p_payload->>'customer_notes', p_payload->>'notes', '')), 1000), '');

  perform assert_open_and_clear(v_zone_id, v_starts_at, v_ends_at, p_allow_unaligned);

  v_today := (now() at time zone 'Asia/Kolkata')::date;
  if p_source = 'online' then
    if v_starts_at < now() + make_interval(mins => setting_int('min_notice_minutes', 15)) then
      raise exception 'SLOT_UNAVAILABLE';
    end if;
    if (v_starts_at at time zone 'Asia/Kolkata')::date > v_today + setting_int('max_advance_days', 14) then
      raise exception 'SLOT_UNAVAILABLE';
    end if;
  else
    if v_ends_at <= now() then raise exception 'INVALID_SLOT'; end if;
    if (v_starts_at at time zone 'Asia/Kolkata')::date > v_today + 366 then
      raise exception 'INVALID_SLOT';
    end if;
  end if;

  v_quote := calculate_booking_price(v_zone_id, v_duration_id, v_players, v_starts_at);
  v_units := (v_quote->>'unit_count')::integer;
  v_subtotal := (v_quote->>'subtotal_paise')::integer;
  v_discount := (v_quote->>'discount_paise')::integer;
  v_total := (v_quote->>'total_paise')::integer;

  -- Membership: validity/balance is checked now and minutes are deducted at
  -- check-in (or direct completion) so unused holds never burn customer minutes.
  v_membership_code := nullif(upper(trim(coalesce(p_payload->>'membership_code', ''))), '');
  if v_membership_code is not null then
    if v_phone is null then raise exception 'MEMBERSHIP_INVALID'; end if;
    select m.* into v_member
    from memberships m
    join customers c on c.id = m.customer_id
    where upper(m.member_code) = v_membership_code and c.phone = v_phone
    for update of m;
    if not found then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'expired' or (v_member.status = 'active' and v_member.expires_at < now()) then
      raise exception 'MEMBERSHIP_EXPIRED';
    end if;
    if v_member.status = 'cancelled' then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'exhausted' or v_member.balance_minutes < v_zd.minutes then
      raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE';
    end if;
    v_member_id := v_member.id;
    v_member_minutes := v_zd.minutes;
    v_payment_method := 'membership';
  else
    v_payment_method := coalesce(nullif(p_payload->>'payment_method', ''), 'pay_at_venue');
    if p_source = 'online' then
      if v_payment_method not in ('pay_at_venue', 'upi') then raise exception 'INVALID_INPUT'; end if;
    else
      if v_payment_method not in ('pay_at_venue', 'upi', 'cash', 'card') then raise exception 'INVALID_INPUT'; end if;
    end if;
  end if;

  if v_phone is not null then
    insert into customers(name, phone, email)
    values (v_name, v_phone, v_email)
    on conflict (phone) do update
      set name = excluded.name,
          email = coalesce(excluded.email, customers.email),
          updated_at = now()
    returning id into v_customer_id;
  end if;

  v_hold_until := case when p_initial_status = 'pending'
    then now() + make_interval(mins => greatest(setting_int('hold_minutes', 30), 5))
    else null end;

  perform set_config('app.actor_id', coalesce(v_actor::text, ''), true);
  perform set_config('app.change_reason',
    case p_source when 'online' then 'Booked online' when 'walk_in' then 'Walk-in created' else 'Created by staff' end,
    true);

  insert into bookings(
    zone_id, duration_id, customer_id, customer_name, customer_phone, customer_email,
    players, unit_count, starts_at, ends_at, status, source,
    subtotal_paise, discount_paise, total_paise,
    payment_method, payment_status, membership_id, membership_minutes,
    promotion_name, customer_notes, expires_at, idempotency_key, created_by
  ) values (
    v_zone_id, v_duration_id, v_customer_id, v_name, v_phone, v_email,
    v_players, v_units, v_starts_at, v_ends_at, p_initial_status, p_source,
    v_subtotal, v_discount, v_total,
    v_payment_method, 'unpaid', v_member_id, v_member_minutes,
    v_quote->>'promotion_name', v_notes, v_hold_until, v_idem, v_actor
  )
  returning id into v_booking_id;

  perform allocate_booking_resources(v_booking_id, v_zone_id, v_starts_at, v_ends_at, v_units);

  -- Optional UPI reference submitted with the booking (kept pending manual verification).
  v_upi_ref := nullif(left(trim(coalesce(p_payload->>'upi_reference', '')), 64), '');
  if v_payment_method = 'upi' and v_total > 0 and v_upi_ref is not null then
    if char_length(v_upi_ref) < 4 then raise exception 'INVALID_PAYMENT'; end if;
    insert into payments(booking_id, customer_id, amount_paise, method, reference, status, notes)
    values (v_booking_id, v_customer_id, v_total, 'upi', v_upi_ref, 'pending_verification',
            'Submitted by customer — awaiting manual verification')
    returning id into v_upi_payment_id;
    perform recalc_booking_payment(v_booking_id);
  end if;

  perform log_audit('booking.created', 'booking', v_booking_id::text, jsonb_build_object(
    'reference', (select reference from bookings where id = v_booking_id),
    'source', p_source, 'total_paise', v_total, 'players', v_players,
    'starts_at', v_starts_at, 'zone', v_zone.name
  ));

  return v_booking_id;
end;
$$;

create or replace function create_online_booking(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  v_id := create_booking_internal(p_payload, 'online', 'pending', false);
  return booking_to_json(v_id, false);
end;
$$;

create or replace function admin_create_booking(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_source text;
  v_allow_unaligned boolean;
  v_booking bookings%rowtype;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;

  v_source := coalesce(nullif(p_payload->>'source', ''), 'walk_in');
  if v_source not in ('walk_in', 'admin') then raise exception 'INVALID_INPUT'; end if;

  v_allow_unaligned := coalesce((p_payload->>'allow_unaligned')::boolean, v_source = 'walk_in');

  v_id := create_booking_internal(p_payload, v_source, 'confirmed', v_allow_unaligned);

  select * into v_booking from bookings where id = v_id;
  if v_booking.payment_method <> 'membership'
     and coalesce((p_payload->>'payment_amount_paise')::integer, 0) > 0 then
    perform record_payment_internal(
      v_id,
      (p_payload->>'payment_amount_paise')::integer,
      coalesce(
        nullif(p_payload->>'payment_collect_method', ''),
        case when v_booking.payment_method in ('upi', 'cash', 'card') then v_booking.payment_method else 'cash' end
      ),
      p_payload->>'payment_reference',
      p_payload->>'payment_notes'
    );
    perform log_audit('payment.recorded', 'booking', v_id::text, jsonb_build_object(
      'booking_reference', v_booking.reference,
      'amount_paise', (p_payload->>'payment_amount_paise')::integer,
      'method', coalesce(
        nullif(p_payload->>'payment_collect_method', ''),
        case when v_booking.payment_method in ('upi', 'cash', 'card') then v_booking.payment_method else 'cash' end
      )
    ));
  end if;

  return booking_to_json(v_id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Status transitions (server enforced state machine)
-- ---------------------------------------------------------------------------
create or replace function admin_update_booking_status(
  p_booking_id uuid,
  p_new_status text,
  p_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
  v_member memberships%rowtype;
  v_actor uuid := auth.uid();
  v_valid boolean := false;
  v_deduct boolean := false;
  v_reason text;
  v_booking_reference text;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_new_status not in ('pending', 'confirmed', 'cancelled', 'expired', 'checked_in', 'completed', 'no_show') then
    raise exception 'INVALID_TRANSITION';
  end if;

  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;

  v_valid := case
    when v_booking.status = 'pending' and p_new_status in ('confirmed', 'cancelled') then true
    when v_booking.status = 'confirmed' and p_new_status in ('checked_in', 'cancelled', 'no_show', 'completed') then true
    when v_booking.status = 'checked_in' and p_new_status in ('completed') then true
    else false
  end;
  if not v_valid then raise exception 'INVALID_TRANSITION'; end if;

  -- Membership deduction happens on check-in or direct completion.
  if p_new_status in ('checked_in', 'completed')
     and v_booking.membership_id is not null
     and not v_booking.membership_deducted then
    select * into v_member from memberships where id = v_booking.membership_id for update;
    if not found or v_member.status = 'cancelled' then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'expired' or v_member.expires_at < now() then
      update memberships set status = 'expired' where id = v_member.id and status = 'active';
      raise exception 'MEMBERSHIP_EXPIRED';
    end if;
    if v_member.balance_minutes < v_booking.membership_minutes then
      raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE';
    end if;
    update memberships
      set balance_minutes = balance_minutes - v_booking.membership_minutes,
          status = case when balance_minutes - v_booking.membership_minutes = 0 then 'exhausted' else 'active' end
      where id = v_member.id
      returning * into v_member;

    insert into membership_transactions(membership_id, booking_id, type, minutes_delta, balance_after, note, created_by)
    values (v_member.id, v_booking.id, 'deduction', -v_booking.membership_minutes, v_member.balance_minutes,
            'Session ' || v_booking.reference, v_actor);
    v_deduct := true;
  end if;

  v_reason := nullif(left(trim(coalesce(p_reason, '')), 300), '');
  if p_new_status = 'cancelled' and v_reason is null then v_reason := 'Cancelled by staff'; end if;

  if p_new_status = 'cancelled' then
    update payments
      set status = 'rejected',
          notes = left(coalesce(notes || ' ', '') || 'Auto-rejected: booking cancelled', 500)
      where booking_id = p_booking_id and status = 'pending_verification';
  end if;

  perform set_config('app.actor_id', coalesce(v_actor::text, ''), true);
  perform set_config('app.change_reason', coalesce(v_reason, ''), true);

  update bookings
    set status = p_new_status,
        membership_deducted = membership_deducted or v_deduct,
        payment_status = case when v_deduct then 'paid' else payment_status end,
        cancelled_reason = case when p_new_status = 'cancelled' then v_reason else cancelled_reason end
    where id = p_booking_id
    returning reference into v_booking_reference;

  perform set_config('app.change_reason', '', true);

  if v_deduct or p_new_status = 'cancelled' then
    perform recalc_booking_payment(p_booking_id);
  end if;

  perform log_audit('booking.status_changed', 'booking', p_booking_id::text, jsonb_build_object(
    'reference', v_booking_reference,
    'from', v_booking.status,
    'to', p_new_status,
    'reason', v_reason,
    'membership_deducted', v_deduct
  ));

  return booking_to_json(p_booking_id, true);
end;
$$;

-- Admin can remove membership coverage before check-in (e.g. insufficient balance at desk)
create or replace function admin_unlink_membership(p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status not in ('pending', 'confirmed') then raise exception 'INVALID_STATE'; end if;
  if v_booking.membership_deducted then raise exception 'INVALID_STATE'; end if;
  if v_booking.membership_id is null then return booking_to_json(p_booking_id, true); end if;

  update bookings
    set membership_id = null,
        membership_minutes = 0,
        payment_method = 'pay_at_venue',
        payment_status = 'unpaid'
    where id = p_booking_id;

  perform recalc_booking_payment(p_booking_id);
  perform log_audit('booking.membership_unlinked', 'booking', p_booking_id::text, jsonb_build_object('reference', v_booking.reference));
  return booking_to_json(p_booking_id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Rescheduling (pending / confirmed only)
-- ---------------------------------------------------------------------------
create or replace function admin_reschedule_booking(p_booking_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
  v_zone zones%rowtype;
  v_zd zone_durations%rowtype;
  v_duration_id uuid;
  v_players integer;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_quote jsonb;
  v_units integer;
  v_member memberships%rowtype;
  v_member_minutes integer;
  v_allow_unaligned boolean := coalesce((p_payload->>'allow_unaligned')::boolean, false);
  v_actor uuid := auth.uid();
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;

  perform expire_pending_bookings();

  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status not in ('pending', 'confirmed') then raise exception 'INVALID_TRANSITION'; end if;

  perform pg_advisory_xact_lock(hashtextextended('booking_zone:' || v_booking.zone_id::text, 0));

  select * into v_zone from zones where id = v_booking.zone_id;

  v_duration_id := coalesce((p_payload->>'duration_id')::uuid, v_booking.duration_id);
  select * into v_zd from zone_durations
  where id = v_duration_id and zone_id = v_booking.zone_id and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  v_players := coalesce((p_payload->>'players')::integer, v_booking.players);
  if v_players < v_zone.min_players or v_players > v_zone.max_players then
    raise exception 'INVALID_PLAYERS';
  end if;

  v_starts_at := coalesce((p_payload->>'starts_at')::timestamptz, v_booking.starts_at);
  v_ends_at := v_starts_at + make_interval(mins => v_zd.minutes);
  if v_ends_at <= now() then raise exception 'INVALID_SLOT'; end if;

  perform assert_open_and_clear(v_booking.zone_id, v_starts_at, v_ends_at, v_allow_unaligned);

  v_quote := calculate_booking_price(v_booking.zone_id, v_duration_id, v_players, v_starts_at);
  v_units := (v_quote->>'unit_count')::integer;

  v_member_minutes := v_booking.membership_minutes;
  if v_booking.membership_id is not null and not v_booking.membership_deducted then
    select * into v_member from memberships where id = v_booking.membership_id for update;
    if v_member.status <> 'active' or v_member.expires_at < now() then raise exception 'MEMBERSHIP_EXPIRED'; end if;
    if v_member.balance_minutes < v_zd.minutes then raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE'; end if;
    v_member_minutes := v_zd.minutes;
  end if;

  -- Release previous allocations, then allocate the new window.
  delete from booking_resources where booking_id = p_booking_id;
  perform allocate_booking_resources(p_booking_id, v_booking.zone_id, v_starts_at, v_ends_at, v_units);

  -- Existing pending UPI references become invalid when the amount changes.
  update payments
    set status = 'rejected',
        notes = left(coalesce(notes || ' ', '') || 'Auto-rejected: booking rescheduled', 500)
    where booking_id = p_booking_id and status = 'pending_verification';

  update bookings
    set duration_id = v_duration_id,
        players = v_players,
        unit_count = v_units,
        starts_at = v_starts_at,
        ends_at = v_ends_at,
        subtotal_paise = (v_quote->>'subtotal_paise')::integer,
        discount_paise = (v_quote->>'discount_paise')::integer,
        total_paise = (v_quote->>'total_paise')::integer,
        promotion_name = v_quote->>'promotion_name',
        membership_minutes = v_member_minutes,
        expires_at = case
          when status = 'pending' and expires_at < now()
            then now() + make_interval(mins => greatest(setting_int('hold_minutes', 30), 5))
          else expires_at end
    where id = p_booking_id;

  perform recalc_booking_payment(p_booking_id);

  perform log_audit('booking.rescheduled', 'booking', p_booking_id::text, jsonb_build_object(
    'reference', v_booking.reference,
    'old_starts_at', v_booking.starts_at,
    'new_starts_at', v_starts_at,
    'old_duration_minutes', (select minutes from zone_durations where id = v_booking.duration_id),
    'new_duration_minutes', v_zd.minutes,
    'old_players', v_booking.players,
    'new_players', v_players,
    'new_total_paise', (v_quote->>'total_paise')::integer
  ));

  return booking_to_json(p_booking_id, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments: manual recording, manual review, customer UPI reference submission
-- ---------------------------------------------------------------------------
create or replace function admin_record_payment(
  p_booking_id uuid,
  p_amount_paise integer,
  p_method text,
  p_reference text default null,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_payment_id uuid;
  v_booking bookings%rowtype;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  v_payment_id := record_payment_internal(p_booking_id, p_amount_paise, p_method, p_reference, p_notes);
  select * into v_booking from bookings where id = p_booking_id;
  perform log_audit('payment.recorded', 'payment', v_payment_id::text, jsonb_build_object(
    'booking_id', p_booking_id,
    'booking_reference', v_booking.reference,
    'amount_paise', p_amount_paise,
    'method', lower(p_method),
    'reference', p_reference
  ));
  return booking_to_json(p_booking_id, true);
end;
$$;

create or replace function admin_review_payment(
  p_payment_id uuid,
  p_action text,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_payment payments%rowtype;
  v_actor uuid := auth.uid();
  v_note text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;

  select * into v_payment from payments where id = p_payment_id for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;

  if p_action = 'verify' then
    if v_payment.status <> 'pending_verification' then raise exception 'INVALID_PAYMENT'; end if;
    update payments
      set status = 'verified', verified_by = v_actor, verified_at = now(),
          notes = coalesce(v_note, notes)
      where id = p_payment_id returning * into v_payment;
  elsif p_action = 'reject' then
    if v_payment.status <> 'pending_verification' then raise exception 'INVALID_PAYMENT'; end if;
    update payments
      set status = 'rejected', notes = coalesce(v_note, notes)
      where id = p_payment_id returning * into v_payment;
  elsif p_action = 'refund' then
    if v_payment.status <> 'verified' then raise exception 'INVALID_PAYMENT'; end if;
    update payments
      set status = 'refunded', notes = coalesce(v_note, notes)
      where id = p_payment_id returning * into v_payment;
  else
    raise exception 'INVALID_INPUT';
  end if;

  if v_payment.booking_id is not null then
    perform recalc_booking_payment(v_payment.booking_id);
  end if;

  perform log_audit('payment.' || p_action, 'payment', p_payment_id::text, jsonb_build_object(
    'booking_id', v_payment.booking_id,
    'membership_id', v_payment.membership_id,
    'amount_paise', v_payment.amount_paise,
    'method', v_payment.method,
    'reference', v_payment.reference,
    'notes', v_note
  ));

  return to_jsonb(v_payment);
end;
$$;

create or replace function submit_upi_payment_reference(
  p_reference text,
  p_phone text,
  p_upi_reference text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text;
  v_booking bookings%rowtype;
  v_upi_ref text;
  v_due integer;
  v_payment_id uuid;
begin
  v_phone := require_phone(p_phone);
  v_upi_ref := nullif(left(trim(coalesce(p_upi_reference, '')), 64), '');
  if v_upi_ref is null or char_length(v_upi_ref) < 4 or v_upi_ref !~ '^[A-Za-z0-9._/-]+$' then
    raise exception 'INVALID_PAYMENT';
  end if;

  select * into v_booking from bookings
  where upper(reference) = upper(trim(coalesce(p_reference, ''))) and customer_phone = v_phone
  for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status not in ('pending', 'confirmed') then raise exception 'INVALID_STATE'; end if;
  if v_booking.payment_method <> 'upi' then raise exception 'INVALID_PAYMENT'; end if;
  if v_booking.membership_deducted then raise exception 'PAYMENT_NOT_REQUIRED'; end if;

  v_due := greatest(v_booking.total_paise - v_booking.amount_paid_paise, 0);
  if v_due <= 0 then raise exception 'PAYMENT_NOT_REQUIRED'; end if;

  if exists (
    select 1 from payments
    where booking_id = v_booking.id and status = 'pending_verification'
  ) then
    raise exception 'PAYMENT_ALREADY_SUBMITTED';
  end if;

  insert into payments(booking_id, customer_id, amount_paise, method, reference, status, notes)
  values (v_booking.id, v_booking.customer_id, v_due, 'upi', v_upi_ref, 'pending_verification',
          'Submitted by customer — awaiting manual verification')
  returning id into v_payment_id;

  perform recalc_booking_payment(v_booking.id);
  perform log_audit('payment.reference_submitted', 'payment', v_payment_id::text, jsonb_build_object(
    'booking_reference', v_booking.reference, 'amount_paise', v_due, 'reference', v_upi_ref
  ));

  return booking_to_json(v_booking.id, false);
end;
$$;
