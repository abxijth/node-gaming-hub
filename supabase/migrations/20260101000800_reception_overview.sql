create function admin_daily_collections(p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_start timestamptz := p_date::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (p_date + 1)::timestamp at time zone 'Asia/Kolkata';
  v_result jsonb;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select jsonb_build_object(
    'total_paise', coalesce(sum(amount_paise), 0),
    'count', coalesce(sum(payment_count), 0),
    'methods', coalesce(jsonb_agg(to_jsonb(grouped) order by method), '[]'::jsonb)
  ) into v_result
  from (
    select method, sum(amount_paise) as amount_paise, count(*) as payment_count
    from payments
    where status = 'verified' and verified_at >= v_start and verified_at < v_end
    group by method
  ) grouped;
  return v_result;
end;
$$;

create function admin_reception_snapshot()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_local timestamp := now() at time zone 'Asia/Kolkata';
  v_open boolean;
  v_minute integer := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select exists (
    select 1 from opening_hours where day_of_week = extract(dow from v_local)::integer
      and not is_closed and v_minute >= open_minute and v_minute < close_minute
  ) into v_open;

  return jsonb_build_object(
    'venue_open', v_open,
    'stations', coalesce((
      select jsonb_agg(to_jsonb(station) order by station.zone_order, station.sort_order, station.code)
      from (
        select r.id, r.code, r.name, r.is_active, z.name as experience, z.sort_order as zone_order, r.sort_order,
          (select c.title from closures c where c.is_active and c.time_range @> now()
            and (c.resource_id = r.id or (c.resource_id is null and (c.zone_id is null or c.zone_id = z.id)))
            order by lower(c.time_range) limit 1) as closure
        from resources r join zones z on z.id = r.zone_id
        where z.is_active
      ) station
    ), '[]'::jsonb),
    'bookings', coalesce((
      select jsonb_agg(to_jsonb(item) order by item.starts_at, item.id)
      from (
        select b.id, b.reference, b.customer_name, b.starts_at, b.ends_at, b.status,
          b.payment_status, b.payment_method, b.expires_at, z.name as experience,
          coalesce((select jsonb_agg(br.resource_id) from booking_resources br
            where br.booking_id = b.id and br.is_active), '[]'::jsonb) as station_ids
        from bookings b join zones z on z.id = b.zone_id
        where b.status = 'checked_in'
          or (b.status = 'confirmed' and b.ends_at > now() and b.starts_at < now() + interval '36 hours')
          or (b.status = 'pending' and b.expires_at >= now())
      ) item
    ), '[]'::jsonb),
    'payment_queue', coalesce((
      select jsonb_agg(to_jsonb(item) order by item.created_at)
      from (
        select p.id, p.booking_id, p.reference, p.amount_paise, p.created_at,
          coalesce(b.customer_name, c.name) as customer_name
        from payments p
        left join bookings b on b.id = p.booking_id
        left join customers c on c.id = p.customer_id
        where p.status = 'pending_verification'
        order by p.created_at
        limit 5
      ) item
    ), '[]'::jsonb),
    'pending_payments', (select count(*) from payments where status = 'pending_verification')
  );
end;
$$;

revoke all on function admin_daily_collections(date) from public, anon;
revoke all on function admin_reception_snapshot() from public, anon;
grant execute on function admin_daily_collections(date) to authenticated;
grant execute on function admin_reception_snapshot() to authenticated;

create function admin_payment_ledger(
  p_view text, p_date date default null, p_search text default null,
  p_status text default null, p_offset integer default 0, p_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_start timestamptz := p_date::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (p_date + 1)::timestamp at time zone 'Asia/Kolkata';
  v_search text := nullif(lower(trim(p_search)), '');
  v_result jsonb;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_view is null or p_view not in ('review', 'today', 'history') then raise exception 'INVALID_INPUT'; end if;
  with matched as (
    select p.id, p.amount_paise, p.method, p.reference, p.status, p.notes, p.created_at, p.verified_at,
      p.booking_id, p.membership_id,
      case when b.id is not null then jsonb_build_object(
        'reference', b.reference, 'customer_name', b.customer_name, 'customer_phone', b.customer_phone
      ) end as booking,
      case when m.id is not null then jsonb_build_object(
        'member_code', m.member_code, 'customer', jsonb_build_object('name', c.name, 'phone', c.phone)
      ) end as membership
    from payments p
    left join bookings b on b.id = p.booking_id
    left join memberships m on m.id = p.membership_id
    left join customers c on c.id = m.customer_id
    where (
      (p_view = 'review' and p.status = 'pending_verification')
      or (p_view = 'today' and p.status = 'verified' and p.verified_at >= v_start and p.verified_at < v_end)
      or (p_view = 'history' and (p_date is null or (p.created_at >= v_start and p.created_at < v_end))
          and (p_status is null or p.status = p_status))
    ) and (v_search is null or strpos(lower(concat_ws(' ', p.reference, b.reference, b.customer_name,
      b.customer_phone, m.member_code, c.name, c.phone, p.method)), v_search) > 0)
  ), page as (
    select * from matched
    order by case when p_view = 'review' then created_at end asc,
      case when p_view = 'today' then verified_at else created_at end desc, id
    offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 50), 1), 500)
  )
  select jsonb_build_object(
    'count', (select count(*) from matched),
    'rows', coalesce(jsonb_agg(to_jsonb(page) order by
      case when p_view = 'review' then created_at end asc,
      case when p_view = 'today' then verified_at else created_at end desc, id), '[]'::jsonb)
  ) into v_result from page;
  return v_result;
end;
$$;

revoke all on function admin_payment_ledger(text, date, text, text, integer, integer) from public, anon;
grant execute on function admin_payment_ledger(text, date, text, text, integer, integer) to authenticated;

create function admin_search_bookings(p_search text)
returns setof bookings language sql stable security invoker set search_path = public as $$
  select b.*
  from bookings b
  join zones z on z.id = b.zone_id
  where is_admin() and strpos(
    lower(concat_ws(' ', b.reference, b.customer_name, b.customer_phone, z.name)),
    lower(trim(p_search))
  ) > 0;
$$;

revoke all on function admin_search_bookings(text) from public, anon;
grant execute on function admin_search_bookings(text) to authenticated;
