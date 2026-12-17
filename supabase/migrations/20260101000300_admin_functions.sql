-- ============================================================================
-- Memberships, customers, enquiries, events, contact, rate limiting
-- ============================================================================

create or replace function generate_member_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_code text;
  v_i integer;
begin
  for v_i in 1..10 loop
    v_code := 'NGH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    if not exists (select 1 from memberships where member_code = v_code) then
      return v_code;
    end if;
  end loop;
  raise exception 'INTERNAL_ERROR';
end;
$$;

create or replace function membership_to_json(p_membership_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id,
    'member_code', m.member_code,
    'status', m.status,
    'balance_minutes', m.balance_minutes,
    'purchased_minutes', m.purchased_minutes,
    'starts_at', m.starts_at,
    'expires_at', m.expires_at,
    'created_at', m.created_at,
    'customer', jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email),
    'plan', jsonb_build_object(
      'id', p.id, 'name', p.name, 'price_paise', p.price_paise,
      'minutes', p.minutes, 'validity_days', p.validity_days
    )
  )
  from memberships m
  join customers c on c.id = m.customer_id
  join plans p on p.id = m.plan_id
  where m.id = p_membership_id;
$$;

create or replace function admin_activate_membership(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_name text;
  v_phone text;
  v_email text;
  v_plan plans%rowtype;
  v_plan_id uuid;
  v_method text;
  v_reference text;
  v_notes text;
  v_customer_id uuid;
  v_code text;
  v_membership_id uuid;
  v_expires timestamptz;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  perform expire_memberships();

  v_name := nullif(left(trim(coalesce(p_payload->>'customer_name', p_payload->>'name', '')), 120), '');
  if v_name is null then raise exception 'INVALID_INPUT'; end if;
  v_phone := require_phone(p_payload->>'phone');
  v_email := nullif(left(trim(coalesce(p_payload->>'email', '')), 200), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT'; end if;

  v_plan_id := (p_payload->>'plan_id')::uuid;
  select * into v_plan from plans where id = v_plan_id and is_active;
  if not found then raise exception 'PLAN_NOT_FOUND'; end if;

  v_method := lower(coalesce(nullif(p_payload->>'payment_method', ''), 'cash'));
  if v_method not in ('cash', 'upi', 'card', 'other') then raise exception 'INVALID_PAYMENT'; end if;
  v_reference := nullif(left(trim(coalesce(p_payload->>'payment_reference', '')), 120), '');
  v_notes := nullif(left(trim(coalesce(p_payload->>'notes', '')), 500), '');

  insert into customers(name, phone, email)
  values (v_name, v_phone, v_email)
  on conflict (phone) do update
    set name = excluded.name,
        email = coalesce(excluded.email, customers.email),
        updated_at = now()
  returning id into v_customer_id;

  v_code := generate_member_code();
  v_expires := now() + make_interval(days => v_plan.validity_days);

  insert into memberships(customer_id, plan_id, member_code, status, balance_minutes, purchased_minutes,
                          starts_at, expires_at, created_by)
  values (v_customer_id, v_plan.id, v_code, 'active', v_plan.minutes, v_plan.minutes,
          now(), v_expires, v_actor)
  returning id into v_membership_id;

  insert into membership_transactions(membership_id, type, minutes_delta, balance_after, note, created_by)
  values (v_membership_id, 'activation', v_plan.minutes, v_plan.minutes,
          'Activated plan ' || v_plan.name, v_actor);

  if v_plan.price_paise > 0 then
    insert into payments(membership_id, customer_id, amount_paise, method, reference, status, notes,
                         recorded_by, verified_by, verified_at)
    values (v_membership_id, v_customer_id, v_plan.price_paise, v_method, v_reference, 'verified',
            coalesce(v_notes, 'Membership activation — ' || v_plan.name), v_actor, v_actor, now());
  end if;

  perform log_audit('membership.activated', 'membership', v_membership_id::text, jsonb_build_object(
    'member_code', v_code, 'plan', v_plan.name, 'minutes', v_plan.minutes,
    'price_paise', v_plan.price_paise, 'method', v_method, 'expires_at', v_expires
  ));

  return membership_to_json(v_membership_id);
end;
$$;

create or replace function admin_renew_membership(
  p_membership_id uuid,
  p_payment_method text default 'cash',
  p_payment_reference text default null,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_membership memberships%rowtype;
  v_plan plans%rowtype;
  v_method text := lower(coalesce(nullif(p_payment_method, ''), 'cash'));
  v_reference text := nullif(left(trim(coalesce(p_payment_reference, '')), 120), '');
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
  v_new_expiry timestamptz;
  v_new_balance integer;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  perform expire_memberships();

  if v_method not in ('cash', 'upi', 'card', 'other') then raise exception 'INVALID_PAYMENT'; end if;

  select * into v_membership from memberships where id = p_membership_id for update;
  if not found then raise exception 'MEMBERSHIP_NOT_FOUND'; end if;
  if v_membership.status = 'cancelled' then raise exception 'INVALID_STATE'; end if;

  select * into v_plan from plans where id = v_membership.plan_id;

  v_new_expiry := greatest(v_membership.expires_at, now()) + make_interval(days => v_plan.validity_days);
  v_new_balance := v_membership.balance_minutes + v_plan.minutes;

  update memberships
    set status = 'active',
        balance_minutes = v_new_balance,
        purchased_minutes = purchased_minutes + v_plan.minutes,
        expires_at = v_new_expiry
    where id = p_membership_id;

  insert into membership_transactions(membership_id, type, minutes_delta, balance_after, note, created_by)
  values (p_membership_id, 'renewal', v_plan.minutes, v_new_balance,
          'Renewed plan ' || v_plan.name || ' — valid till ' || to_char(v_new_expiry at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
          v_actor);

  if v_plan.price_paise > 0 then
    insert into payments(membership_id, customer_id, amount_paise, method, reference, status, notes,
                         recorded_by, verified_by, verified_at)
    values (p_membership_id, v_membership.customer_id, v_plan.price_paise, v_method, v_reference, 'verified',
            coalesce(v_notes, 'Membership renewal — ' || v_plan.name), v_actor, v_actor, now());
  end if;

  perform log_audit('membership.renewed', 'membership', p_membership_id::text, jsonb_build_object(
    'member_code', v_membership.member_code, 'minutes_added', v_plan.minutes,
    'new_balance', v_new_balance, 'new_expiry', v_new_expiry, 'method', v_method,
    'price_paise', v_plan.price_paise
  ));

  return membership_to_json(p_membership_id);
end;
$$;

create or replace function admin_adjust_membership(
  p_membership_id uuid,
  p_minutes_delta integer,
  p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_membership memberships%rowtype;
  v_new_balance integer;
  v_new_status text;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_minutes_delta is null or p_minutes_delta = 0 then raise exception 'INVALID_INPUT'; end if;
  if v_note is null then raise exception 'INVALID_INPUT'; end if;

  select * into v_membership from memberships where id = p_membership_id for update;
  if not found then raise exception 'MEMBERSHIP_NOT_FOUND'; end if;
  if v_membership.status = 'cancelled' then raise exception 'INVALID_STATE'; end if;

  v_new_balance := v_membership.balance_minutes + p_minutes_delta;
  if v_new_balance < 0 then raise exception 'INVALID_BALANCE'; end if;

  if v_new_balance = 0 then
    v_new_status := 'exhausted';
  elsif v_membership.status = 'expired' or v_membership.expires_at < now() then
    v_new_status := 'expired';
  else
    v_new_status := 'active';
  end if;

  update memberships
    set balance_minutes = v_new_balance, status = v_new_status
    where id = p_membership_id;

  insert into membership_transactions(membership_id, type, minutes_delta, balance_after, note, created_by)
  values (p_membership_id, 'adjustment', p_minutes_delta, v_new_balance, v_note, v_actor);

  perform log_audit('membership.adjusted', 'membership', p_membership_id::text, jsonb_build_object(
    'member_code', v_membership.member_code, 'minutes_delta', p_minutes_delta,
    'new_balance', v_new_balance, 'note', v_note
  ));

  return membership_to_json(p_membership_id);
end;
$$;

create or replace function admin_update_membership_status(
  p_membership_id uuid,
  p_status text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_membership memberships%rowtype;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('active', 'cancelled') then raise exception 'INVALID_INPUT'; end if;

  select * into v_membership from memberships where id = p_membership_id for update;
  if not found then raise exception 'MEMBERSHIP_NOT_FOUND'; end if;

  if p_status = 'cancelled' then
    if v_membership.status = 'cancelled' then raise exception 'INVALID_STATE'; end if;
    update memberships set status = 'cancelled' where id = p_membership_id;
  else
    if v_membership.status = 'cancelled' then raise exception 'INVALID_STATE'; end if;
    if v_membership.expires_at < now() then raise exception 'MEMBERSHIP_EXPIRED'; end if;
    update memberships
      set status = case when balance_minutes = 0 then 'exhausted' else 'active' end
      where id = p_membership_id;
  end if;

  perform log_audit('membership.status_changed', 'membership', p_membership_id::text, jsonb_build_object(
    'member_code', v_membership.member_code, 'from', v_membership.status, 'to', p_status
  ));

  return membership_to_json(p_membership_id);
end;
$$;

create or replace function admin_update_customer(p_customer_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_customer customers%rowtype;
  v_name text;
  v_email text;
  v_notes text;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_customer from customers where id = p_customer_id for update;
  if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;

  v_name := coalesce(nullif(left(trim(coalesce(p_payload->>'name', '')), 120), ''), v_customer.name);
  v_email := case when p_payload ? 'email'
    then nullif(left(trim(coalesce(p_payload->>'email', '')), 200), '')
    else v_customer.email end;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT'; end if;
  v_notes := case when p_payload ? 'notes'
    then nullif(left(trim(coalesce(p_payload->>'notes', '')), 2000), '')
    else v_customer.notes end;

  update customers
    set name = v_name, email = v_email, notes = v_notes
    where id = p_customer_id
    returning * into v_customer;

  perform log_audit('customer.updated', 'customer', p_customer_id::text, jsonb_build_object(
    'name', v_customer.name, 'phone', v_customer.phone
  ));

  return to_jsonb(v_customer);
end;
$$;

create or replace function admin_run_maintenance()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_bookings integer;
  v_memberships integer;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;
  v_bookings := expire_pending_bookings();
  v_memberships := expire_memberships();
  return jsonb_build_object('expired_bookings', v_bookings, 'expired_memberships', v_memberships);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public submission functions (called only from Cloudflare Pages Functions)
-- ---------------------------------------------------------------------------
create or replace function submit_membership_enquiry(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(left(trim(coalesce(p_payload->>'name', '')), 120), '');
  v_phone text;
  v_message text := nullif(left(trim(coalesce(p_payload->>'message', '')), 1000), '');
  v_plan_id uuid;
  v_id uuid;
begin
  if v_name is null then raise exception 'INVALID_INPUT'; end if;
  v_phone := require_phone(p_payload->>'phone');
  if p_payload ? 'plan_id' and nullif(p_payload->>'plan_id', '') is not null then
    v_plan_id := (p_payload->>'plan_id')::uuid;
    if not exists (select 1 from plans where id = v_plan_id and is_active) then raise exception 'PLAN_NOT_FOUND'; end if;
  end if;

  insert into membership_enquiries(plan_id, name, phone, message)
  values (v_plan_id, v_name, v_phone, v_message)
  returning id into v_id;

  insert into audit_logs(actor_id, action, entity_type, entity_id, details)
  values (null, 'membership.enquiry_created', 'membership_enquiry', v_id::text,
          jsonb_build_object('name', v_name, 'plan_id', v_plan_id));

  return jsonb_build_object('id', v_id, 'status', 'new');
end;
$$;

create or replace function register_for_event(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event events%rowtype;
  v_event_id uuid;
  v_name text := nullif(left(trim(coalesce(p_payload->>'name', '')), 120), '');
  v_phone text;
  v_email text := nullif(left(trim(coalesce(p_payload->>'email', '')), 200), '');
  v_notes text := nullif(left(trim(coalesce(p_payload->>'notes', '')), 500), '');
  v_count integer;
  v_id uuid;
begin
  if v_name is null then raise exception 'INVALID_INPUT'; end if;
  v_phone := require_phone(p_payload->>'phone');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT'; end if;

  v_event_id := (p_payload->>'event_id')::uuid;
  select * into v_event from events where id = v_event_id for update;
  if not found or v_event.status <> 'published' then raise exception 'EVENT_NOT_FOUND'; end if;
  if not v_event.registration_open or v_event.starts_at < now() then raise exception 'REGISTRATION_CLOSED'; end if;

  select count(*) into v_count from event_registrations
  where event_id = v_event_id and phone = v_phone;
  if v_count > 0 then raise exception 'ALREADY_REGISTERED'; end if;

  if v_event.capacity is not null then
    select count(*) into v_count from event_registrations
    where event_id = v_event_id and status in ('new', 'confirmed');
    if v_count >= v_event.capacity then raise exception 'EVENT_FULL'; end if;
  end if;

  begin
    insert into event_registrations(event_id, name, phone, email, notes)
    values (v_event_id, v_name, v_phone, v_email, v_notes)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ALREADY_REGISTERED';
  end;

  insert into audit_logs(actor_id, action, entity_type, entity_id, details)
  values (null, 'event.registration_created', 'event_registration', v_id::text,
          jsonb_build_object('event_id', v_event_id, 'name', v_name));

  return jsonb_build_object('id', v_id, 'status', 'new', 'event_id', v_event_id);
end;
$$;

create or replace function submit_contact_message(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(left(trim(coalesce(p_payload->>'name', '')), 120), '');
  v_message text := nullif(left(trim(coalesce(p_payload->>'message', '')), 4000), '');
  v_email text := nullif(left(trim(coalesce(p_payload->>'email', '')), 200), '');
  v_phone text := nullif(trim(coalesce(p_payload->>'phone', '')), '');
  v_subject text := nullif(left(trim(coalesce(p_payload->>'subject', '')), 160), '');
  v_id uuid;
begin
  if v_name is null or v_message is null then raise exception 'INVALID_INPUT'; end if;
  if v_phone is not null then v_phone := require_phone(v_phone); end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT'; end if;
  if v_phone is null and v_email is null then raise exception 'INVALID_INPUT'; end if;

  insert into contact_messages(name, phone, email, subject, message)
  values (v_name, v_phone, v_email, v_subject, v_message)
  returning id into v_id;

  insert into audit_logs(actor_id, action, entity_type, entity_id, details)
  values (null, 'contact.message_created', 'contact_message', v_id::text,
          jsonb_build_object('name', v_name, 'subject', v_subject));

  return jsonb_build_object('id', v_id, 'status', 'new');
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixed-window rate limiting (service role / API only)
-- ---------------------------------------------------------------------------
create or replace function check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_limit is null or p_limit <= 0 or p_window_seconds is null or p_window_seconds <= 0 then
    raise exception 'INVALID_INPUT';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  delete from rate_limits where window_start < now() - interval '2 days';

  insert into rate_limits(key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;
