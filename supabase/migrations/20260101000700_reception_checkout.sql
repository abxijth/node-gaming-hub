-- A session that's still checked in remains physically occupied for an immediate handover.
create or replace function allocate_booking_resources(
  p_booking_id uuid, p_zone_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_units integer
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_range tstzrange := tstzrange(p_starts_at, p_ends_at, '[)');
  v_resource uuid;
begin
  for i in 1..p_units loop
    select r.id into v_resource
    from resources r
    where r.zone_id = p_zone_id and r.is_active
      and not exists (
        select 1 from booking_resources br join bookings b on b.id = br.booking_id
        where br.resource_id = r.id and br.is_active
          and (br.time_range && v_range
            or (p_starts_at <= now() and b.status = 'checked_in' and b.starts_at <= now()))
      )
      and not exists (
        select 1 from closures c where c.is_active and c.time_range && v_range
          and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = p_zone_id)))
      )
    order by r.sort_order, r.code
    limit 1;
    if v_resource is null then raise exception 'SLOT_UNAVAILABLE'; end if;
    begin
      insert into booking_resources(booking_id, resource_id, time_range, is_active)
      values (p_booking_id, v_resource, v_range, true);
    exception when exclusion_violation then
      raise exception 'SLOT_UNAVAILABLE';
    end;
  end loop;
end;
$$;

create function admin_quote_walk_in(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz,
  p_membership_code text default null, p_phone text default null
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_quote jsonb;
  v_minutes integer;
  v_ends_at timestamptz;
  v_range tstzrange;
  v_available integer;
  v_member memberships%rowtype;
  v_code text := nullif(upper(trim(p_membership_code)), '');
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_players is null or p_starts_at is null then raise exception 'INVALID_INPUT'; end if;
  v_quote := calculate_booking_price(p_zone_id, p_duration_id, p_players, p_starts_at);
  select minutes into v_minutes from zone_durations where id = p_duration_id;
  v_ends_at := p_starts_at + make_interval(mins => v_minutes);
  if v_ends_at <= now() or (p_starts_at at time zone 'Asia/Kolkata')::date > (now() at time zone 'Asia/Kolkata')::date + 366
  then raise exception 'INVALID_SLOT'; end if;
  perform assert_open_and_clear(p_zone_id, p_starts_at, v_ends_at, true);
  v_range := tstzrange(p_starts_at, v_ends_at, '[)');

  if v_code is not null then
    if nullif(trim(p_phone), '') is null then raise exception 'MEMBERSHIP_INVALID'; end if;
    select m.* into v_member
    from memberships m join customers c on c.id = m.customer_id
    where upper(m.member_code) = v_code and c.phone = require_phone(p_phone);
    if not found or v_member.status = 'cancelled' then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'expired' or v_member.expires_at < greatest(now(), p_starts_at)
    then raise exception 'MEMBERSHIP_EXPIRED'; end if;
    if v_member.status = 'exhausted' or v_member.balance_minutes < v_minutes
    then raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE'; end if;
  end if;

  select count(*) into v_available
  from resources r
  where r.zone_id = p_zone_id and r.is_active
    and not exists (
      select 1 from booking_resources br join bookings b on b.id = br.booking_id
      where br.resource_id = r.id and br.is_active
        and (b.status <> 'pending' or b.expires_at >= now())
        and (br.time_range && v_range
          or (p_starts_at <= now() and b.status = 'checked_in' and b.starts_at <= now()))
    )
    and not exists (
      select 1 from closures c where c.is_active and c.time_range && v_range
        and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = p_zone_id)))
    );

  return v_quote || jsonb_build_object(
    'available_stations', v_available,
    'ends_at', v_ends_at,
    'due_paise', case when v_code is not null then 0 else (v_quote->>'total_paise')::integer end,
    'membership_minutes', case when v_code is not null then v_minutes else 0 end
  );
end;
$$;

create function admin_checkout_walk_in(
  p_payload jsonb, p_checkout_key uuid, p_expected_due_paise integer, p_start_now boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_key text := 'reception:' || p_checkout_key::text;
  v_existing bookings%rowtype;
  v_quote jsonb;
  v_booking jsonb;
  v_booking_id uuid;
  v_starts_at timestamptz := (p_payload->>'starts_at')::timestamptz;
  v_method text := p_payload->>'payment_method';
  v_due integer;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_checkout_key is null or p_start_now is null or p_expected_due_paise is null then raise exception 'INVALID_INPUT'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  select * into v_existing from bookings where idempotency_key = v_key;
  if found then
    if v_existing.source <> 'walk_in' or v_existing.created_by is distinct from auth.uid() then raise exception 'FORBIDDEN'; end if;
    return booking_to_json(v_existing.id, true);
  end if;

  if v_starts_at is null or (p_start_now and
      (v_starts_at > now() or v_starts_at < now() - interval '5 minutes'))
      or (not p_start_now and v_starts_at <= now())
  then raise exception 'INVALID_SLOT'; end if;
  if p_start_now then v_starts_at := now(); end if;
  if nullif(trim(p_payload->>'name'), '') is null then raise exception 'INVALID_INPUT'; end if;
  if p_start_now and v_method = 'pay_at_venue' then raise exception 'INVALID_PAYMENT'; end if;

  v_quote := admin_quote_walk_in(
    (p_payload->>'zone_id')::uuid, (p_payload->>'duration_id')::uuid,
    (p_payload->>'players')::integer, v_starts_at, p_payload->>'membership_code', p_payload->>'phone'
  );
  v_due := (v_quote->>'due_paise')::integer;
  if v_due <> p_expected_due_paise then raise exception 'PRICE_CHANGED'; end if;
  if v_due > 0 and (v_method is null or v_method not in ('cash', 'card', 'upi', 'pay_at_venue'))
  then raise exception 'INVALID_PAYMENT'; end if;
  if v_due > 0 and v_method <> 'pay_at_venue' and not coalesce((p_payload->>'payment_confirmed')::boolean, false)
  then raise exception 'PAYMENT_NOT_CONFIRMED'; end if;

  -- Whitelist the fields used here. The existing allocator and check-in transition
  -- perform the authoritative checks; an error rolls back the booking and payment.
  v_booking := admin_create_booking(jsonb_build_object(
    'idempotency_key', v_key, 'source', 'walk_in', 'allow_unaligned', true,
    'zone_id', p_payload->>'zone_id', 'duration_id', p_payload->>'duration_id',
    'players', p_payload->>'players', 'starts_at', v_starts_at,
    'name', p_payload->>'name', 'phone', p_payload->>'phone',
    'membership_code', p_payload->>'membership_code', 'customer_notes', p_payload->>'customer_notes',
    'payment_method', case when v_due > 0 then v_method else 'pay_at_venue' end
  ));
  v_booking_id := (v_booking->>'id')::uuid;
  if v_booking->>'payment_method' <> 'membership' and (v_booking->>'total_paise')::integer <> v_due
  then raise exception 'PRICE_CHANGED'; end if;
  if v_due > 0 and v_method <> 'pay_at_venue' then
    perform admin_record_payment(v_booking_id, v_due, v_method, p_payload->>'payment_reference', null);
  elsif v_booking->>'payment_method' <> 'membership' then
    perform recalc_booking_payment(v_booking_id);
  end if;
  if p_start_now then
    return admin_update_booking_status(v_booking_id, 'checked_in', 'Started at reception');
  end if;
  return booking_to_json(v_booking_id, true);
end;
$$;

revoke all on function admin_quote_walk_in(uuid, uuid, integer, timestamptz, text, text) from public, anon;
revoke all on function admin_checkout_walk_in(jsonb, uuid, integer, boolean) from public, anon;
grant execute on function admin_quote_walk_in(uuid, uuid, integer, timestamptz, text, text) to authenticated;
grant execute on function admin_checkout_walk_in(jsonb, uuid, integer, boolean) to authenticated;

create function admin_check_in_at_reception(p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status <> 'confirmed' then raise exception 'INVALID_TRANSITION'; end if;
  perform pg_advisory_xact_lock(hashtextextended('booking_zone:' || v_booking.zone_id::text, 0));
  if v_booking.starts_at > now() or v_booking.ends_at <= now() then raise exception 'CHECK_IN_WINDOW'; end if;
  if v_booking.membership_id is null and v_booking.total_paise > v_booking.amount_paid_paise
  then raise exception 'PAYMENT_NOT_CONFIRMED'; end if;
  if not exists (select 1 from booking_resources where booking_id = p_booking_id and is_active)
    or exists (
      select 1 from booking_resources assigned join resources r on r.id = assigned.resource_id
      where assigned.booking_id = p_booking_id and assigned.is_active and (
        not r.is_active
        or exists (
          select 1 from booking_resources other join bookings b on b.id = other.booking_id
          where other.resource_id = r.id and other.is_active and b.id <> p_booking_id and b.status = 'checked_in'
        )
        or exists (
          select 1 from closures c where c.is_active and c.time_range @> now()
            and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = r.zone_id)))
        )
      )
    )
  then raise exception 'SLOT_UNAVAILABLE'; end if;
  return admin_update_booking_status(p_booking_id, 'checked_in', 'Checked in at reception');
end;
$$;

revoke all on function admin_check_in_at_reception(uuid) from public, anon;
grant execute on function admin_check_in_at_reception(uuid) to authenticated;
