create function valid_game_rates(p_rates jsonb) returns boolean
language sql immutable strict set search_path = public as $$
  select case when jsonb_typeof(p_rates) <> 'object' then false else
    p_rates <> '{}'::jsonb and not exists (
      select 1 from jsonb_each(p_rates) as rate(minutes, price)
      where minutes !~ '^[1-9][0-9]{0,3}$'
        or jsonb_typeof(price) <> 'number' or price::text !~ '^(0|[1-9][0-9]{0,6})$'
    ) end;
$$;

create table games (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references zones(id) on delete restrict,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  cover_url text check (char_length(cover_url) <= 2048 and cover_url ~ '^https?://'),
  igdb_id integer check (igdb_id > 0),
  status text not null default 'draft' check (status in ('draft', 'coming_soon', 'available')),
  rates_paise jsonb check (valid_game_rates(rates_paise))
);
create unique index games_igdb_zone_idx on games (zone_id, igdb_id) where igdb_id is not null;
create trigger games_audit after insert or update or delete on games for each row execute function audit_row_change();
alter table games enable row level security;
grant select on games to anon;
grant select, insert, update, delete on games to authenticated;
grant all on games to service_role;
create policy "Public and staff can read published games" on games for select to anon, authenticated
  using (status <> 'draft' and exists (select 1 from zones where zones.id = games.zone_id and zones.is_active));
create policy "Owners manage games" on games for all to authenticated using (is_owner()) with check (is_owner());

alter table zones
  add column extra_controller_paise integer not null default 0 check (extra_controller_paise between 0 and 999999),
  add column max_extra_controllers smallint not null default 0 check (max_extra_controllers between 0 and 12);
alter table zone_durations add column is_standard boolean not null default true;
alter table bookings
  add column game_id uuid references games(id) on delete set null,
  add column game_title text,
  add column extra_controllers smallint not null default 0 check (extra_controllers between 0 and 12),
  add column controller_charge_paise integer not null default 0 check (controller_charge_paise >= 0);
create index bookings_game_idx on bookings (game_id) where game_id is not null;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('game-covers', 'game-covers', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']);
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'create policy "Game covers are public" on storage.objects for select to anon, authenticated
      using (bucket_id = ''game-covers'')';
    execute 'create policy "Owners add game covers" on storage.objects for insert to authenticated
      with check (bucket_id = ''game-covers'' and public.is_owner())';
    execute 'create policy "Owners remove game covers" on storage.objects for delete to authenticated
      using (bucket_id = ''game-covers'' and public.is_owner())';
  end if;
end $$;

-- The same pricing function serves online quotes, booking writes and Reception.
create function calculate_booking_price(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz,
  p_game_id uuid, p_extra_controllers integer
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_zone zones%rowtype;
  v_duration zone_durations%rowtype;
  v_game games%rowtype;
  v_price integer;
  v_units integer;
  v_base integer;
  v_extra_controllers integer;
  v_controllers integer;
  v_local timestamp;
  v_dow integer;
  v_minute integer;
  v_best integer := 0;
  v_best_name text;
  v_promo promotions%rowtype;
  v_discount integer;
begin
  if p_starts_at is null then raise exception 'INVALID_INPUT'; end if;
  select * into v_zone from zones where id = p_zone_id and is_active;
  if not found then raise exception 'ZONE_NOT_FOUND'; end if;
  select * into v_duration from zone_durations
    where id = p_duration_id and zone_id = p_zone_id and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  if p_game_id is not null then
    select * into v_game from games where id = p_game_id and zone_id = p_zone_id and status = 'available';
    if not found then raise exception 'GAME_UNAVAILABLE'; end if;
  end if;
  if v_game.rates_paise is not null then
    v_price := (v_game.rates_paise ->> v_duration.minutes::text)::integer;
  elsif v_duration.is_standard then
    v_price := v_duration.price_paise;
  end if;
  if v_price is null then raise exception 'DURATION_NOT_FOUND'; end if;
  if p_players is null or p_players < v_zone.min_players or p_players > v_zone.max_players then
    raise exception 'INVALID_PLAYERS';
  end if;
  v_extra_controllers := case when v_zone.slug = 'console-lounge' then p_players - 1 else p_extra_controllers end;
  if v_extra_controllers is null or v_extra_controllers < 0
      or (v_zone.slug <> 'console-lounge' and v_extra_controllers > v_zone.max_extra_controllers) then
    raise exception 'INVALID_CONTROLLERS';
  end if;

  v_units := ceil(p_players::numeric / v_zone.players_per_resource)::integer;
  v_base := v_price * p_players;
  v_controllers := v_zone.extra_controller_paise * v_extra_controllers;
  v_local := p_starts_at at time zone 'Asia/Kolkata';
  v_dow := extract(dow from v_local)::integer;
  v_minute := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;

  -- Existing promotions apply to the session price, not to controller rentals.
  for v_promo in select * from promotions where is_active order by sort_order, created_at loop
    continue when p_players < v_promo.min_players;
    continue when v_base < v_promo.min_subtotal_paise;
    continue when v_promo.days_of_week is not null and not (v_dow = any(v_promo.days_of_week));
    continue when v_promo.starts_on is not null and v_local::date < v_promo.starts_on;
    continue when v_promo.ends_on is not null and v_local::date > v_promo.ends_on;
    continue when v_promo.start_minute is not null and v_promo.end_minute is not null
      and not (v_minute >= v_promo.start_minute and v_minute < v_promo.end_minute);
    if v_promo.discount_type = 'percent' then
      v_discount := floor(v_base * v_promo.discount_value / 100.0)::integer;
    else
      v_discount := v_promo.discount_value;
    end if;
    if v_promo.max_discount_paise is not null then v_discount := least(v_discount, v_promo.max_discount_paise); end if;
    v_discount := least(greatest(v_discount, 0), v_base);
    if v_discount > v_best then
      v_best := v_discount;
      v_best_name := v_promo.name;
    end if;
  end loop;

  return jsonb_build_object(
    'zone_id', p_zone_id, 'duration_id', p_duration_id, 'duration_minutes', v_duration.minutes,
    'players', p_players, 'unit_count', v_units, 'unit_price_paise', v_price,
    'game_id', p_game_id, 'game_title', v_game.title,
    'extra_controllers', v_extra_controllers, 'controller_charge_paise', v_controllers,
    'subtotal_paise', v_base + v_controllers, 'discount_paise', v_best,
    'total_paise', v_base + v_controllers - v_best, 'promotion_name', v_best_name
  );
end $$;

create or replace function calculate_booking_price(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz
)
returns jsonb language sql stable security definer set search_path = public as $$
  select calculate_booking_price($1, $2, $3, $4, null, 0);
$$;

create function get_booking_quote(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz,
  p_game_id uuid, p_extra_controllers integer
) returns jsonb language sql stable security definer set search_path = public as $$
  select calculate_booking_price(p_zone_id, p_duration_id, p_players, p_starts_at, p_game_id, p_extra_controllers);
$$;

revoke all on function calculate_booking_price(uuid, uuid, integer, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function get_booking_quote(uuid, uuid, integer, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function get_booking_quote(uuid, uuid, integer, timestamptz, uuid, integer) to service_role;

-- Return the booked title and controller price even if the catalogue changes later.
alter function booking_to_json(uuid, boolean) rename to booking_base_json;
create function booking_to_json(p_booking_id uuid, p_admin boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  select booking_base_json(b.id, p_admin) || jsonb_build_object(
    'game_id', b.game_id, 'game_title', b.game_title, 'extra_controllers', b.extra_controllers,
    'controller_charge_paise', b.controller_charge_paise
  ) from bookings b where b.id = p_booking_id;
$$;
revoke all on function booking_to_json(uuid, boolean) from public, anon, authenticated;
grant execute on function booking_to_json(uuid, boolean) to service_role;

create or replace function create_booking_internal(
  p_payload jsonb, p_source text, p_initial_status text, p_allow_unaligned boolean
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
  v_idem text;
  v_existing bookings%rowtype;
  v_actor uuid := auth.uid();
  v_subtotal integer;
  v_discount integer;
  v_total integer;
  v_today date;
  v_hold_until timestamptz;
  v_upi_ref text;
  v_game_id uuid;
  v_extra_controllers integer;
begin
  v_idem := nullif(left(trim(coalesce(p_payload->>'idempotency_key', '')), 100), '');
  v_zone_id := (p_payload->>'zone_id')::uuid;
  if v_idem is not null then
    -- Serialize retries before checking the existing row, even if request details differ.
    perform pg_advisory_xact_lock(hashtextextended('booking_request:' || v_idem, 0));
    select * into v_existing from bookings where idempotency_key = v_idem;
    if found then
      if p_source = 'online' and v_existing.customer_phone is distinct from normalize_phone(p_payload->>'phone') then
        raise exception 'INVALID_INPUT';
      end if;
      return v_existing.id;
    end if;
  end if;

  v_game_id := (p_payload->>'game_id')::uuid;
  if v_game_id is not null then
    perform 1 from games where id = v_game_id and zone_id = v_zone_id for key share;
    if not found then raise exception 'GAME_UNAVAILABLE'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('booking_zone:' || v_zone_id::text, 0));
  perform expire_pending_bookings();
  select * into v_zone from zones where id = v_zone_id and is_active;
  if not found then raise exception 'ZONE_NOT_FOUND'; end if;
  v_duration_id := (p_payload->>'duration_id')::uuid;
  select * into v_zd from zone_durations where id = v_duration_id and zone_id = v_zone_id and is_active;
  if not found then raise exception 'DURATION_NOT_FOUND'; end if;

  v_players := (p_payload->>'players')::integer;
  v_starts_at := (p_payload->>'starts_at')::timestamptz;
  if v_players is null or v_starts_at is null then raise exception 'INVALID_INPUT'; end if;
  if v_players < v_zone.min_players or v_players > v_zone.max_players then raise exception 'INVALID_PLAYERS'; end if;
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
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT'; end if;
  v_notes := nullif(left(trim(coalesce(p_payload->>'customer_notes', p_payload->>'notes', '')), 1000), '');

  perform assert_open_and_clear(v_zone_id, v_starts_at, v_ends_at, p_allow_unaligned);
  v_today := (now() at time zone 'Asia/Kolkata')::date;
  if p_source = 'online' then
    if v_starts_at < now() + make_interval(mins => setting_int('min_notice_minutes', 15)) or
      (v_starts_at at time zone 'Asia/Kolkata')::date > v_today + setting_int('max_advance_days', 14)
    then raise exception 'SLOT_UNAVAILABLE'; end if;
  elsif v_ends_at <= now() or (v_starts_at at time zone 'Asia/Kolkata')::date > v_today + 366 then
    raise exception 'INVALID_SLOT';
  end if;

  v_extra_controllers := coalesce((p_payload->>'extra_controllers')::integer, 0);
  v_quote := calculate_booking_price(v_zone_id, v_duration_id, v_players, v_starts_at, v_game_id, v_extra_controllers);
  v_extra_controllers := (v_quote->>'extra_controllers')::integer;
  v_units := (v_quote->>'unit_count')::integer;
  v_subtotal := (v_quote->>'subtotal_paise')::integer;
  v_discount := (v_quote->>'discount_paise')::integer;
  v_total := (v_quote->>'total_paise')::integer;
  if p_payload->>'expected_total_paise' is not null and (p_payload->>'expected_total_paise')::integer <> v_total then
    raise exception 'PRICE_CHANGED';
  end if;

  v_membership_code := nullif(upper(trim(coalesce(p_payload->>'membership_code', ''))), '');
  if v_membership_code is not null then
    if v_extra_controllers > 0 then raise exception 'MEMBERSHIP_CONTROLLERS'; end if;
    if v_phone is null then raise exception 'MEMBERSHIP_INVALID'; end if;
    select m.* into v_member from memberships m join customers c on c.id = m.customer_id
      where upper(m.member_code) = v_membership_code and c.phone = v_phone for update of m;
    if not found or v_member.status = 'cancelled' then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'expired' or (v_member.status = 'active' and v_member.expires_at < now()) then
      raise exception 'MEMBERSHIP_EXPIRED';
    end if;
    if v_member.status = 'exhausted' or v_member.balance_minutes < v_zd.minutes then
      raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE';
    end if;
    v_member_id := v_member.id;
    v_member_minutes := v_zd.minutes;
    v_payment_method := 'membership';
  else
    v_payment_method := coalesce(nullif(p_payload->>'payment_method', ''), 'pay_at_venue');
    if (p_source = 'online' and v_payment_method not in ('pay_at_venue', 'upi'))
      or (p_source <> 'online' and v_payment_method not in ('pay_at_venue', 'upi', 'cash', 'card'))
    then raise exception 'INVALID_INPUT'; end if;
  end if;

  if v_phone is not null then
    insert into customers(name, phone, email) values (v_name, v_phone, v_email)
    on conflict (phone) do update
      set name = excluded.name, email = coalesce(excluded.email, customers.email), updated_at = now()
    returning id into v_customer_id;
  end if;
  v_hold_until := case when p_initial_status = 'pending'
    then now() + make_interval(mins => greatest(setting_int('hold_minutes', 30), 5)) end;
  perform set_config('app.actor_id', coalesce(v_actor::text, ''), true);
  perform set_config('app.change_reason',
    case p_source when 'online' then 'Booked online' when 'walk_in' then 'Walk-in created' else 'Created by staff' end,
    true);

  insert into bookings(
    zone_id, duration_id, customer_id, customer_name, customer_phone, customer_email,
    players, unit_count, starts_at, ends_at, status, source, subtotal_paise, discount_paise, total_paise,
    payment_method, payment_status, membership_id, membership_minutes,
    promotion_name, customer_notes, expires_at, idempotency_key, created_by,
    game_id, game_title, extra_controllers, controller_charge_paise
  ) values (
    v_zone_id, v_duration_id, v_customer_id, v_name, v_phone, v_email,
    v_players, v_units, v_starts_at, v_ends_at, p_initial_status, p_source, v_subtotal, v_discount, v_total,
    v_payment_method, 'unpaid', v_member_id, v_member_minutes,
    v_quote->>'promotion_name', v_notes, v_hold_until, v_idem, v_actor,
    v_game_id, v_quote->>'game_title', v_extra_controllers, (v_quote->>'controller_charge_paise')::integer
  ) returning id into v_booking_id;

  perform allocate_booking_resources(v_booking_id, v_zone_id, v_starts_at, v_ends_at, v_units);
  v_upi_ref := nullif(left(trim(coalesce(p_payload->>'upi_reference', '')), 64), '');
  if v_payment_method = 'upi' and v_total > 0 and v_upi_ref is not null then
    if char_length(v_upi_ref) < 4 then raise exception 'INVALID_PAYMENT'; end if;
    insert into payments(booking_id, customer_id, amount_paise, method, reference, status, notes)
    values (v_booking_id, v_customer_id, v_total, 'upi', v_upi_ref, 'pending_verification',
      'Submitted by customer — awaiting manual verification');
    perform recalc_booking_payment(v_booking_id);
  end if;
  perform log_audit('booking.created', 'booking', v_booking_id::text, jsonb_build_object(
    'reference', (select reference from bookings where id = v_booking_id),
    'source', p_source, 'total_paise', v_total, 'players', v_players,
    'starts_at', v_starts_at, 'zone', v_zone.name, 'game', v_quote->>'game_title',
    'extra_controllers', v_extra_controllers
  ));
  return v_booking_id;
end $$;

create function admin_quote_walk_in(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz,
  p_membership_code text, p_phone text, p_game_id uuid, p_extra_controllers integer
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
  v_quote := calculate_booking_price(p_zone_id, p_duration_id, p_players, p_starts_at, p_game_id, p_extra_controllers);
  v_minutes := (v_quote->>'duration_minutes')::integer;
  v_ends_at := p_starts_at + make_interval(mins => v_minutes);
  if v_ends_at <= now() or (p_starts_at at time zone 'Asia/Kolkata')::date > (now() at time zone 'Asia/Kolkata')::date + 366
  then raise exception 'INVALID_SLOT'; end if;
  perform assert_open_and_clear(p_zone_id, p_starts_at, v_ends_at, true);
  v_range := tstzrange(p_starts_at, v_ends_at, '[)');

  if v_code is not null then
    if (v_quote->>'extra_controllers')::integer > 0 then raise exception 'MEMBERSHIP_CONTROLLERS'; end if;
    if nullif(trim(p_phone), '') is null then raise exception 'MEMBERSHIP_INVALID'; end if;
    select m.* into v_member from memberships m join customers c on c.id = m.customer_id
      where upper(m.member_code) = v_code and c.phone = require_phone(p_phone);
    if not found or v_member.status = 'cancelled' then raise exception 'MEMBERSHIP_INVALID'; end if;
    if v_member.status = 'expired' or v_member.expires_at < greatest(now(), p_starts_at)
    then raise exception 'MEMBERSHIP_EXPIRED'; end if;
    if v_member.status = 'exhausted' or v_member.balance_minutes < v_minutes
    then raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE'; end if;
  end if;
  select count(*) into v_available from resources r
  where r.zone_id = p_zone_id and r.is_active
    and not exists (
      select 1 from booking_resources br join bookings b on b.id = br.booking_id
      where br.resource_id = r.id and br.is_active and (b.status <> 'pending' or b.expires_at >= now())
        and (br.time_range && v_range
          or (p_starts_at <= now() and b.status = 'checked_in' and b.starts_at <= now()))
    )
    and not exists (
      select 1 from closures c where c.is_active and c.time_range && v_range
        and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = p_zone_id)))
    );
  return v_quote || jsonb_build_object(
    'available_stations', v_available, 'ends_at', v_ends_at,
    'due_paise', case when v_code is not null then 0 else (v_quote->>'total_paise')::integer end,
    'membership_minutes', case when v_code is not null then v_minutes else 0 end
  );
end $$;

create or replace function admin_quote_walk_in(
  p_zone_id uuid, p_duration_id uuid, p_players integer, p_starts_at timestamptz,
  p_membership_code text default null, p_phone text default null
) returns jsonb language sql stable security definer set search_path = public as $$
  select admin_quote_walk_in($1, $2, $3, $4, $5, $6, null, 0);
$$;
revoke all on function admin_quote_walk_in(uuid, uuid, integer, timestamptz, text, text, uuid, integer) from public, anon;
grant execute on function admin_quote_walk_in(uuid, uuid, integer, timestamptz, text, text, uuid, integer) to authenticated;

create or replace function admin_checkout_walk_in(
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
      or (not p_start_now and v_starts_at <= now()) then raise exception 'INVALID_SLOT'; end if;
  if p_start_now then v_starts_at := now(); end if;
  if nullif(trim(p_payload->>'name'), '') is null then raise exception 'INVALID_INPUT'; end if;
  if p_start_now and v_method = 'pay_at_venue' then raise exception 'INVALID_PAYMENT'; end if;

  v_quote := admin_quote_walk_in(
    (p_payload->>'zone_id')::uuid, (p_payload->>'duration_id')::uuid,
    (p_payload->>'players')::integer, v_starts_at, p_payload->>'membership_code', p_payload->>'phone',
    (p_payload->>'game_id')::uuid, coalesce((p_payload->>'extra_controllers')::integer, 0)
  );
  v_due := (v_quote->>'due_paise')::integer;
  if v_due <> p_expected_due_paise then raise exception 'PRICE_CHANGED'; end if;
  if v_due > 0 and (v_method is null or v_method not in ('cash', 'card', 'upi', 'pay_at_venue'))
  then raise exception 'INVALID_PAYMENT'; end if;
  if v_due > 0 and v_method <> 'pay_at_venue' and not coalesce((p_payload->>'payment_confirmed')::boolean, false)
  then raise exception 'PAYMENT_NOT_CONFIRMED'; end if;
  v_booking := admin_create_booking(jsonb_build_object(
    'idempotency_key', v_key, 'source', 'walk_in', 'allow_unaligned', true,
    'zone_id', p_payload->>'zone_id', 'duration_id', p_payload->>'duration_id',
    'players', p_payload->>'players', 'starts_at', v_starts_at,
    'name', p_payload->>'name', 'phone', p_payload->>'phone',
    'membership_code', p_payload->>'membership_code', 'customer_notes', p_payload->>'customer_notes',
    'game_id', p_payload->>'game_id', 'extra_controllers', p_payload->>'extra_controllers',
    'expected_total_paise', v_quote->>'total_paise',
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
end $$;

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
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  perform expire_pending_bookings();
  select * into v_booking from bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if v_booking.status not in ('pending', 'confirmed') then raise exception 'INVALID_TRANSITION'; end if;
  perform pg_advisory_xact_lock(hashtextextended('booking_zone:' || v_booking.zone_id::text, 0));
  select * into v_zone from zones where id = v_booking.zone_id;
  v_duration_id := coalesce((p_payload->>'duration_id')::uuid, v_booking.duration_id);
  v_players := coalesce((p_payload->>'players')::integer, v_booking.players);
  v_starts_at := coalesce((p_payload->>'starts_at')::timestamptz, v_booking.starts_at);

  if v_duration_id = v_booking.duration_id and v_players = v_booking.players
      and (v_booking.game_title is not null or v_booking.extra_controllers > 0) then
    -- Moving an unchanged session preserves the amount the customer agreed to.
    v_ends_at := v_starts_at + (v_booking.ends_at - v_booking.starts_at);
    v_quote := to_jsonb(v_booking);
  else
    if v_booking.game_title is not null and v_booking.game_id is null then
      raise exception 'GAME_UNAVAILABLE';
    end if;
    select * into v_zd from zone_durations where id = v_duration_id and zone_id = v_zone.id and is_active;
    if not found then raise exception 'DURATION_NOT_FOUND'; end if;
    v_ends_at := v_starts_at + make_interval(mins => v_zd.minutes);
    v_quote := calculate_booking_price(v_zone.id, v_duration_id, v_players, v_starts_at, v_booking.game_id, v_booking.extra_controllers);
  end if;
  if v_ends_at <= now() then raise exception 'INVALID_SLOT'; end if;
  perform assert_open_and_clear(v_booking.zone_id, v_starts_at, v_ends_at, v_allow_unaligned);
  v_units := (v_quote->>'unit_count')::integer;
  v_member_minutes := v_booking.membership_minutes;
  if v_booking.membership_id is not null and not v_booking.membership_deducted then
    if (v_quote->>'extra_controllers')::integer > 0 then raise exception 'MEMBERSHIP_CONTROLLERS'; end if;
    v_member_minutes := extract(epoch from (v_ends_at - v_starts_at))::integer / 60;
    select * into v_member from memberships where id = v_booking.membership_id for update;
    if v_member.status <> 'active' or v_member.expires_at < now() then raise exception 'MEMBERSHIP_EXPIRED'; end if;
    if v_member.balance_minutes < v_member_minutes then raise exception 'MEMBERSHIP_INSUFFICIENT_BALANCE'; end if;
  end if;
  delete from booking_resources where booking_id = p_booking_id;
  perform allocate_booking_resources(p_booking_id, v_booking.zone_id, v_starts_at, v_ends_at, v_units);

  if (v_booking.game_title is null and v_booking.extra_controllers = 0)
      or (v_quote->>'total_paise')::integer <> v_booking.total_paise then
    update payments set status = 'rejected',
      notes = left(coalesce(notes || ' ', '') || 'Auto-rejected: booking rescheduled', 500)
      where booking_id = p_booking_id and status = 'pending_verification';
  end if;
  update bookings set duration_id = v_duration_id, players = v_players, unit_count = v_units,
    starts_at = v_starts_at, ends_at = v_ends_at, subtotal_paise = (v_quote->>'subtotal_paise')::integer,
    discount_paise = (v_quote->>'discount_paise')::integer, total_paise = (v_quote->>'total_paise')::integer,
    controller_charge_paise = (v_quote->>'controller_charge_paise')::integer,
    extra_controllers = (v_quote->>'extra_controllers')::integer,
    promotion_name = v_quote->>'promotion_name', membership_minutes = v_member_minutes
    where id = p_booking_id;
  perform recalc_booking_payment(p_booking_id);
  perform log_audit('booking.rescheduled', 'booking', p_booking_id::text, jsonb_build_object(
    'reference', v_booking.reference, 'old_starts_at', v_booking.starts_at, 'new_starts_at', v_starts_at,
    'old_duration_minutes', extract(epoch from (v_booking.ends_at - v_booking.starts_at)) / 60,
    'new_duration_minutes', extract(epoch from (v_ends_at - v_starts_at)) / 60,
    'old_players', v_booking.players, 'new_players', v_players, 'new_total_paise', (v_quote->>'total_paise')::integer
  ));
  return booking_to_json(p_booking_id, true);
end $$;
