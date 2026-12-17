-- ============================================================================
-- Core helpers: permissions, settings, pricing, availability, expiry, JSON
-- ============================================================================

create or replace function is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and is_active and role in ('owner', 'staff')
  );
$$;

create or replace function is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and is_active and role = 'owner'
  );
$$;

create or replace function setting_text(p_key text, p_default text default null)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value #>> '{}' from settings where key = p_key), p_default);
$$;

create or replace function setting_int(p_key text, p_default integer default 0)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::integer from settings where key = p_key), p_default);
$$;

create or replace function log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
begin
  select email into v_email from profiles where id = v_actor;
  insert into audit_logs(actor_id, actor_email, action, entity_type, entity_id, details)
  values (v_actor, v_email, p_action, p_entity_type, p_entity_id, p_details);
end;
$$;

create or replace function normalize_phone(p_phone text)
returns text language plpgsql immutable as $$
declare
  v text;
begin
  v := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  if length(v) = 12 and left(v, 2) = '91' then
    v := right(v, 10);
  elsif length(v) = 11 and left(v, 1) = '0' then
    v := right(v, 10);
  end if;
  return v;
end;
$$;

create or replace function require_phone(p_phone text)
returns text language plpgsql immutable as $$
declare
  v text := normalize_phone(p_phone);
begin
  if v !~ '^[6-9][0-9]{9}$' then
    raise exception 'INVALID_PHONE';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Server-authoritative pricing
-- ---------------------------------------------------------------------------
create or replace function calculate_booking_price(
  p_zone_id uuid,
  p_duration_id uuid,
  p_players integer,
  p_starts_at timestamptz
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_zone zones%rowtype;
  v_zd zone_durations%rowtype;
  v_units integer;
  v_subtotal integer;
  v_local timestamp;
  v_dow integer;
  v_minute integer;
  v_best integer := 0;
  v_best_name text;
  v_promo record;
  v_discount integer;
begin
  if p_starts_at is null then
    raise exception 'INVALID_INPUT';
  end if;

  select * into v_zone from zones where id = p_zone_id and is_active;
  if not found then raise exception 'ZONE_NOT_FOUND'; end if;

  select * into v_zd from zone_durations
  where id = p_duration_id and zone_id = p_zone_id and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  if p_players is null or p_players < v_zone.min_players or p_players > v_zone.max_players then
    raise exception 'INVALID_PLAYERS';
  end if;

  v_units := ceil(p_players::numeric / v_zone.players_per_resource)::integer;
  v_subtotal := v_zd.price_paise * v_units;

  v_local := p_starts_at at time zone 'Asia/Kolkata';
  v_dow := extract(dow from v_local)::integer; -- 0 = Sunday
  v_minute := (extract(hour from v_local)::integer * 60) + extract(minute from v_local)::integer;

  -- Best single applicable auto-promotion is applied (promotions do not stack).
  for v_promo in select * from promotions where is_active order by sort_order, created_at loop
    continue when p_players < v_promo.min_players;
    continue when v_subtotal < v_promo.min_subtotal_paise;
    continue when v_promo.days_of_week is not null and not (v_dow = any(v_promo.days_of_week));
    continue when v_promo.starts_on is not null and v_local::date < v_promo.starts_on;
    continue when v_promo.ends_on is not null and v_local::date > v_promo.ends_on;
    continue when v_promo.start_minute is not null and v_promo.end_minute is not null
      and not (v_minute >= v_promo.start_minute and v_minute < v_promo.end_minute);

    if v_promo.discount_type = 'percent' then
      v_discount := floor(v_subtotal * v_promo.discount_value / 100.0)::integer;
    else
      v_discount := v_promo.discount_value;
    end if;
    if v_promo.max_discount_paise is not null then
      v_discount := least(v_discount, v_promo.max_discount_paise);
    end if;
    v_discount := least(greatest(v_discount, 0), v_subtotal);

    if v_discount > v_best then
      v_best := v_discount;
      v_best_name := v_promo.name;
    end if;
  end loop;

  return jsonb_build_object(
    'zone_id', p_zone_id,
    'duration_id', p_duration_id,
    'duration_minutes', v_zd.minutes,
    'players', p_players,
    'unit_count', v_units,
    'unit_price_paise', v_zd.price_paise,
    'subtotal_paise', v_subtotal,
    'discount_paise', v_best,
    'total_paise', v_subtotal - v_best,
    'promotion_name', v_best_name
  );
end;
$$;

create or replace function get_booking_quote(
  p_zone_id uuid,
  p_duration_id uuid,
  p_players integer,
  p_starts_at timestamptz
) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return calculate_booking_price(p_zone_id, p_duration_id, p_players, p_starts_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Pending hold expiry & membership expiry
-- ---------------------------------------------------------------------------
create or replace function expire_pending_bookings()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  perform set_config('app.change_reason', 'Pending hold expired', true);
  with expired as (
    update bookings
      set status = 'expired'
      where status = 'pending' and expires_at < now()
      returning id
  )
  select count(*) into v_count from expired;
  perform set_config('app.change_reason', '', true);
  return v_count;
end;
$$;

create or replace function expire_memberships()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with expired as (
    update memberships
      set status = 'expired'
      where status = 'active' and expires_at < now()
      returning id, balance_minutes
  ),
  logged as (
    insert into membership_transactions(membership_id, type, minutes_delta, balance_after, note)
    select id, 'expiry', 0, balance_minutes, 'Membership validity expired' from expired
    returning membership_id
  )
  select count(*) into v_count from logged;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Booking window validation (opening hours, alignment, venue closures)
-- ---------------------------------------------------------------------------
create or replace function assert_open_and_clear(
  p_zone_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_allow_unaligned boolean default false
) returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_start_local timestamp;
  v_end_local timestamp;
  v_dow integer;
  v_oh opening_hours%rowtype;
  v_start_min integer;
  v_end_min integer;
  v_interval integer;
begin
  if p_ends_at <= p_starts_at then
    raise exception 'INVALID_INPUT';
  end if;

  v_start_local := p_starts_at at time zone 'Asia/Kolkata';
  v_end_local := p_ends_at at time zone 'Asia/Kolkata';
  v_dow := extract(dow from v_start_local)::integer;

  select * into v_oh from opening_hours where day_of_week = v_dow;
  if not found or v_oh.is_closed then
    raise exception 'VENUE_CLOSED';
  end if;

  v_start_min := floor(extract(epoch from (v_start_local - date_trunc('day', v_start_local))) / 60)::integer;
  if v_end_local::date = v_start_local::date then
    v_end_min := floor(extract(epoch from (v_end_local - date_trunc('day', v_end_local))) / 60)::integer;
  elsif v_end_local::date = v_start_local::date + 1 and v_end_local = date_trunc('day', v_end_local) then
    v_end_min := 1440;
  else
    raise exception 'OUTSIDE_OPENING_HOURS';
  end if;

  if v_start_min < v_oh.open_minute or v_end_min > v_oh.close_minute then
    raise exception 'OUTSIDE_OPENING_HOURS';
  end if;

  v_interval := greatest(setting_int('slot_interval_minutes', 30), 5);
  if not p_allow_unaligned and ((v_start_min - v_oh.open_minute) % v_interval) <> 0 then
    raise exception 'INVALID_SLOT';
  end if;

  if exists (
    select 1 from closures c
    where c.is_active
      and c.time_range && tstzrange(p_starts_at, p_ends_at, '[)')
      and c.resource_id is null
      and (c.zone_id is null or c.zone_id = p_zone_id)
  ) then
    raise exception 'VENUE_CLOSED';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Slot availability for a zone/date/duration/players (individual resources)
-- ---------------------------------------------------------------------------
create or replace function public_get_availability(
  p_zone_id uuid,
  p_date date,
  p_duration_minutes integer,
  p_players integer,
  p_ignore_horizon boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_zone zones%rowtype;
  v_dur zone_durations%rowtype;
  v_oh opening_hours%rowtype;
  v_day_start timestamptz;
  v_open timestamptz;
  v_close timestamptz;
  v_units integer;
  v_interval integer;
  v_min_notice integer;
  v_horizon date;
  v_today date;
  v_slot record;
  v_avail integer;
  v_ok boolean;
  v_slots jsonb := '[]'::jsonb;
  v_reason text;
begin
  perform expire_pending_bookings();

  select * into v_zone from zones where id = p_zone_id and is_active;
  if not found then raise exception 'ZONE_NOT_FOUND'; end if;

  if p_date is null then raise exception 'INVALID_INPUT'; end if;

  select * into v_dur from zone_durations
  where zone_id = p_zone_id and minutes = p_duration_minutes and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  if p_players is null or p_players < v_zone.min_players or p_players > v_zone.max_players then
    raise exception 'INVALID_PLAYERS';
  end if;

  v_units := ceil(p_players::numeric / v_zone.players_per_resource)::integer;
  v_today := (now() at time zone 'Asia/Kolkata')::date;
  v_horizon := v_today + setting_int('max_advance_days', 14);
  v_min_notice := setting_int('min_notice_minutes', 15);
  v_interval := greatest(setting_int('slot_interval_minutes', 30), 5);

  select * into v_oh from opening_hours where day_of_week = extract(dow from p_date)::integer;
  if not found or v_oh.is_closed then
    return jsonb_build_object(
      'date', p_date, 'closed', true, 'reason', 'Closed on this day',
      'units_required', v_units, 'duration_minutes', p_duration_minutes, 'slots', '[]'::jsonb
    );
  end if;

  v_day_start := (p_date::timestamp at time zone 'Asia/Kolkata');
  v_open := v_day_start + make_interval(mins => v_oh.open_minute);
  v_close := v_day_start + make_interval(mins => v_oh.close_minute);

  if p_date < v_today then
    v_reason := 'This date is in the past';
  elsif p_date > v_horizon and not p_ignore_horizon then
    v_reason := 'This date is beyond the online booking window';
  end if;

  for v_slot in
    select gs as s, gs + make_interval(mins => p_duration_minutes) as e
    from generate_series(
      v_open,
      v_close - make_interval(mins => p_duration_minutes),
      make_interval(mins => v_interval)
    ) gs
  loop
    select count(*) into v_avail
    from resources r
    where r.zone_id = p_zone_id and r.is_active
      and not exists (
        select 1 from booking_resources br
        where br.resource_id = r.id and br.is_active
          and br.time_range && tstzrange(v_slot.s, v_slot.e, '[)')
      )
      and not exists (
        select 1 from closures c
        where c.is_active
          and c.time_range && tstzrange(v_slot.s, v_slot.e, '[)')
          and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = p_zone_id)))
      );

    v_ok := v_avail >= v_units
      and (p_ignore_horizon or p_date <= v_horizon)
      and p_date >= v_today
      and v_slot.s >= now() + make_interval(mins => v_min_notice);

    v_slots := v_slots || jsonb_build_array(jsonb_build_object(
      'starts_at', v_slot.s,
      'ends_at', v_slot.e,
      'available', v_ok,
      'units_available', v_avail,
      'units_required', v_units
    ));
  end loop;

  return jsonb_build_object(
    'date', p_date,
    'closed', false,
    'reason', v_reason,
    'open_minute', v_oh.open_minute,
    'close_minute', v_oh.close_minute,
    'duration_minutes', p_duration_minutes,
    'units_required', v_units,
    'slots', v_slots
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Booking JSON representation
-- ---------------------------------------------------------------------------
create or replace function booking_to_json(p_booking_id uuid, p_admin boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id', b.id,
    'reference', b.reference,
    'status', b.status,
    'source', b.source,
    'customer_name', b.customer_name,
    'customer_phone', b.customer_phone,
    'customer_email', b.customer_email,
    'players', b.players,
    'unit_count', b.unit_count,
    'starts_at', b.starts_at,
    'ends_at', b.ends_at,
    'subtotal_paise', b.subtotal_paise,
    'discount_paise', b.discount_paise,
    'total_paise', b.total_paise,
    'amount_paid_paise', b.amount_paid_paise,
    'balance_paise', case when b.payment_method = 'membership' and b.total_paise > 0
      then 0 else greatest(b.total_paise - b.amount_paid_paise, 0) end,
    'payment_method', b.payment_method,
    'payment_status', b.payment_status,
    'promotion_name', b.promotion_name,
    'membership_id', b.membership_id,
    'membership_minutes', b.membership_minutes,
    'membership_deducted', b.membership_deducted,
    'customer_notes', b.customer_notes,
    'admin_notes', case when p_admin then b.admin_notes else null end,
    'expires_at', b.expires_at,
    'checked_in_at', b.checked_in_at,
    'completed_at', b.completed_at,
    'cancelled_at', b.cancelled_at,
    'cancelled_reason', b.cancelled_reason,
    'created_at', b.created_at,
    'zone', (select jsonb_build_object('id', z.id, 'name', z.name, 'slug', z.slug, 'accent', z.accent)
             from zones z where z.id = b.zone_id),
    'duration', (select jsonb_build_object('id', zd.id, 'minutes', zd.minutes, 'label', zd.label)
                 from zone_durations zd where zd.id = b.duration_id),
    'resources', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name) order by r.code)
      from booking_resources br
      join resources r on r.id = br.resource_id
      where br.booking_id = b.id
        and (br.is_active or not exists (
          select 1 from booking_resources br2 where br2.booking_id = b.id and br2.is_active
        ))
    ), '[]'::jsonb),
    'payments', case when p_admin then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'amount_paise', p.amount_paise, 'method', p.method,
        'reference', p.reference, 'status', p.status, 'notes', p.notes,
        'created_at', p.created_at, 'verified_at', p.verified_at
      ) order by p.created_at desc)
      from payments p where p.booking_id = b.id
    ), '[]'::jsonb) else null end
  ) into v_result
  from bookings b
  where b.id = p_booking_id;

  return v_result;
end;
$$;

create or replace function get_customer_public_booking(p_reference text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text;
  v_id uuid;
begin
  v_phone := require_phone(p_phone);
  select id into v_id from bookings
  where upper(reference) = upper(trim(p_reference)) and customer_phone = v_phone;
  if v_id is null then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  return booking_to_json(v_id, false);
end;
$$;
