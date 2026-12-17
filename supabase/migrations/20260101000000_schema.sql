-- ============================================================================
-- Node Gaming Hub — core schema
-- All monetary values are integer paise. All gaming balances are integer minutes.
-- Business timezone: Asia/Kolkata (handled in functions).
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Settings & website content
-- ---------------------------------------------------------------------------
create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table site_content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ---------------------------------------------------------------------------
-- Opening hours & closures (IST minutes from local midnight; 1440 = midnight)
-- ---------------------------------------------------------------------------
create table opening_hours (
  id uuid primary key default gen_random_uuid(),
  day_of_week smallint not null unique check (day_of_week between 0 and 6),
  is_closed boolean not null default false,
  open_minute smallint not null check (open_minute between 0 and 1440),
  close_minute smallint not null check (close_minute between 0 and 1440),
  updated_at timestamptz not null default now(),
  check (close_minute > open_minute)
);

create table closures (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  reason text,
  time_range tstzrange not null,
  resource_id uuid, -- nullable: venue/zone wide
  zone_id uuid,     -- nullable: venue wide
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not isempty(time_range))
);

-- ---------------------------------------------------------------------------
-- Zones, durations (pricing), resources
-- ---------------------------------------------------------------------------
create table zones (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 1 and 80),
  tagline text,
  description text,
  equipment text,
  features jsonb not null default '[]'::jsonb,
  image_url text,
  accent text not null default 'violet' check (accent in ('violet', 'cyan', 'magenta', 'lime')),
  min_players smallint not null default 1 check (min_players >= 1),
  max_players smallint not null default 1 check (max_players >= min_players),
  players_per_resource smallint not null default 1 check (players_per_resource >= 1),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table zone_durations (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references zones(id) on delete cascade,
  minutes integer not null check (minutes between 10 and 720),
  price_paise integer not null check (price_paise >= 0),
  label text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (zone_id, minutes)
);

create table resources (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references zones(id) on delete cascade,
  code text not null check (char_length(code) between 1 and 40),
  name text not null check (char_length(name) between 1 and 80),
  description text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (zone_id, code)
);

alter table closures
  add constraint closures_resource_id_fkey foreign key (resource_id) references resources(id) on delete cascade,
  add constraint closures_zone_id_fkey foreign key (zone_id) references zones(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Customers & membership plans
-- ---------------------------------------------------------------------------
create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  phone text unique check (phone ~ '^[6-9][0-9]{9}$'),
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 1 and 80),
  description text,
  price_paise integer not null check (price_paise >= 0),
  minutes integer not null check (minutes > 0),
  validity_days integer not null default 30 check (validity_days between 1 and 3650),
  features jsonb not null default '[]'::jsonb,
  is_popular boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete restrict,
  plan_id uuid not null references plans(id) on delete restrict,
  member_code text not null unique,
  status text not null default 'active' check (status in ('active', 'expired', 'exhausted', 'cancelled')),
  balance_minutes integer not null default 0 check (balance_minutes >= 0),
  purchased_minutes integer not null default 0 check (purchased_minutes >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memberships_customer_idx on memberships(customer_id);
create index memberships_status_expiry_idx on memberships(status, expires_at);

-- ---------------------------------------------------------------------------
-- Promotions (auto-applied server-side)
-- ---------------------------------------------------------------------------
create table promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  description text,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0),
  min_players integer not null default 1 check (min_players >= 1),
  min_subtotal_paise integer not null default 0 check (min_subtotal_paise >= 0),
  days_of_week smallint[],
  start_minute smallint check (start_minute between 0 and 1440),
  end_minute smallint check (end_minute between 0 and 1440),
  max_discount_paise integer check (max_discount_paise >= 0),
  starts_on date,
  ends_on date,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value between 1 and 100),
  check (start_minute is null or end_minute is null or end_minute > start_minute)
);

-- ---------------------------------------------------------------------------
-- Bookings, resource allocations, history
-- ---------------------------------------------------------------------------
create table bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('NGH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  zone_id uuid not null references zones(id) on delete restrict,
  duration_id uuid not null references zone_durations(id) on delete restrict,
  customer_id uuid references customers(id) on delete set null,
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[6-9][0-9]{9}$'),
  customer_email text,
  players integer not null check (players > 0),
  unit_count integer not null check (unit_count > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'expired', 'checked_in', 'completed', 'no_show')),
  source text not null default 'online' check (source in ('online', 'walk_in', 'admin')),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  total_paise integer not null check (total_paise >= 0),
  amount_paid_paise integer not null default 0 check (amount_paid_paise >= 0),
  payment_method text not null default 'pay_at_venue' check (payment_method in ('pay_at_venue', 'upi', 'cash', 'card', 'membership')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending_verification', 'partial', 'paid', 'refunded')),
  membership_id uuid references memberships(id) on delete set null,
  membership_minutes integer not null default 0 check (membership_minutes >= 0),
  membership_deducted boolean not null default false,
  promotion_name text,
  customer_notes text,
  admin_notes text,
  expires_at timestamptz,
  checked_in_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_reason text,
  idempotency_key text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (discount_paise <= subtotal_paise),
  check (total_paise = subtotal_paise - discount_paise),
  check (status <> 'pending' or expires_at is not null)
);
create unique index bookings_idempotency_key_idx on bookings(idempotency_key) where idempotency_key is not null;
create index bookings_starts_at_idx on bookings(starts_at desc);
create index bookings_status_idx on bookings(status);
create index bookings_customer_idx on bookings(customer_id);
create index bookings_zone_time_idx on bookings(zone_id, starts_at);
create index bookings_reference_idx on bookings(reference);

create table booking_resources (
  booking_id uuid not null references bookings(id) on delete cascade,
  resource_id uuid not null references resources(id) on delete restrict,
  time_range tstzrange not null,
  is_active boolean not null default true,
  primary key (booking_id, resource_id)
);
create index booking_resources_resource_idx on booking_resources(resource_id);
create index booking_resources_active_idx on booking_resources(is_active);

-- The core double-booking guard: no two ACTIVE reservations may overlap on the
-- same physical resource. Expired/cancelled/completed/no-show rows are inactive.
alter table booking_resources
  add constraint booking_resources_no_overlap
  exclude using gist (resource_id with =, time_range with &&)
  where (is_active);

create table booking_status_history (
  id bigserial primary key,
  booking_id uuid not null references bookings(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid,
  reason text,
  created_at timestamptz not null default now()
);
create index booking_status_history_booking_idx on booking_status_history(booking_id, created_at);

-- ---------------------------------------------------------------------------
-- Payments (manually verified) & membership ledger
-- ---------------------------------------------------------------------------
create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references bookings(id) on delete restrict,
  membership_id uuid references memberships(id) on delete restrict,
  customer_id uuid references customers(id) on delete set null,
  amount_paise integer not null check (amount_paise > 0),
  method text not null check (method in ('upi', 'cash', 'card', 'other')),
  reference text,
  status text not null default 'pending_verification' check (status in ('pending_verification', 'verified', 'rejected', 'refunded')),
  notes text,
  recorded_by uuid,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (booking_id is not null or membership_id is not null)
);
create index payments_booking_idx on payments(booking_id);
create index payments_membership_idx on payments(membership_id);
create index payments_status_idx on payments(status);
create index payments_created_idx on payments(created_at desc);

create table membership_transactions (
  id bigserial primary key,
  membership_id uuid not null references memberships(id) on delete cascade,
  booking_id uuid references bookings(id) on delete set null,
  type text not null check (type in ('activation', 'renewal', 'deduction', 'refund', 'adjustment', 'expiry')),
  minutes_delta integer not null,
  balance_after integer not null check (balance_after >= 0),
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index membership_transactions_membership_idx on membership_transactions(membership_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Events, gallery, enquiries
-- ---------------------------------------------------------------------------
create table events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null check (char_length(title) between 1 and 140),
  summary text,
  description text,
  event_type text not null default 'tournament' check (event_type in ('tournament', 'event', 'offer')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  venue_info text,
  entry_fee_paise integer not null default 0 check (entry_fee_paise >= 0),
  capacity integer check (capacity is null or capacity > 0),
  registration_open boolean not null default true,
  image_url text,
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_starts_idx on events(starts_at);

create table event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email text,
  notes text,
  status text not null default 'new' check (status in ('new', 'confirmed', 'waitlisted', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, phone)
);
create index event_registrations_event_idx on event_registrations(event_id);

create table gallery_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  caption text,
  image_url text not null,
  storage_path text,
  category text not null default 'Hub' check (char_length(category) between 1 and 40),
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  phone text,
  email text,
  subject text,
  message text not null check (char_length(message) between 1 and 4000),
  status text not null default 'new' check (status in ('new', 'read', 'closed')),
  created_at timestamptz not null default now()
);
create index contact_messages_created_idx on contact_messages(created_at desc);

create table membership_enquiries (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references plans(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  message text,
  status text not null default 'new' check (status in ('new', 'contacted', 'converted', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index membership_enquiries_created_idx on membership_enquiries(created_at desc);

-- ---------------------------------------------------------------------------
-- Staff profiles, audit logs, rate limits
-- ---------------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on profiles(lower(email));

create table audit_logs (
  id bigserial primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs(created_at desc);
create index audit_logs_entity_idx on audit_logs(entity_type, entity_id);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- Generic updated_at + audit triggers for config/content tables
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid;
  v_email text;
  v_entity_id text;
  v_details jsonb;
begin
  v_actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  select email into v_email from profiles where id = v_actor;
  if tg_op = 'INSERT' then
    v_entity_id := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'key');
    v_details := jsonb_build_object('new', to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    v_entity_id := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'key');
    v_details := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  else
    v_entity_id := coalesce(to_jsonb(old)->>'id', to_jsonb(old)->>'key');
    v_details := jsonb_build_object('old', to_jsonb(old));
  end if;
  insert into audit_logs(actor_id, actor_email, action, entity_type, entity_id, details)
  values (v_actor, v_email, lower(tg_op), tg_table_name, v_entity_id, v_details);
  return coalesce(new, old);
end;
$$;

create trigger zones_updated_at before update on zones for each row execute function set_updated_at();
create trigger zone_durations_updated_at before update on zone_durations for each row execute function set_updated_at();
create trigger resources_updated_at before update on resources for each row execute function set_updated_at();
create trigger plans_updated_at before update on plans for each row execute function set_updated_at();
create trigger promotions_updated_at before update on promotions for each row execute function set_updated_at();
create trigger events_updated_at before update on events for each row execute function set_updated_at();
create trigger gallery_items_updated_at before update on gallery_items for each row execute function set_updated_at();
create trigger opening_hours_updated_at before update on opening_hours for each row execute function set_updated_at();
create trigger closures_updated_at before update on closures for each row execute function set_updated_at();
create trigger profiles_updated_at before update on profiles for each row execute function set_updated_at();
create trigger memberships_updated_at before update on memberships for each row execute function set_updated_at();
create trigger customers_updated_at before update on customers for each row execute function set_updated_at();
create trigger event_registrations_updated_at before update on event_registrations for each row execute function set_updated_at();
create trigger membership_enquiries_updated_at before update on membership_enquiries for each row execute function set_updated_at();

create trigger zones_audit after insert or update or delete on zones for each row execute function audit_row_change();
create trigger zone_durations_audit after insert or update or delete on zone_durations for each row execute function audit_row_change();
create trigger resources_audit after insert or update or delete on resources for each row execute function audit_row_change();
create trigger plans_audit after insert or update or delete on plans for each row execute function audit_row_change();
create trigger promotions_audit after insert or update or delete on promotions for each row execute function audit_row_change();
create trigger events_audit after insert or update or delete on events for each row execute function audit_row_change();
create trigger gallery_items_audit after insert or update or delete on gallery_items for each row execute function audit_row_change();
create trigger opening_hours_audit after insert or update or delete on opening_hours for each row execute function audit_row_change();
create trigger closures_audit after insert or update or delete on closures for each row execute function audit_row_change();
create trigger profiles_audit after insert or update or delete on profiles for each row execute function audit_row_change();
create trigger site_content_audit after insert or update or delete on site_content for each row execute function audit_row_change();
create trigger settings_audit after insert or update or delete on settings for each row execute function audit_row_change();

-- ---------------------------------------------------------------------------
-- Booking triggers: timestamps, auto history, resource activation sync
-- ---------------------------------------------------------------------------
create or replace function bookings_before_update()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if new.status is distinct from old.status then
    if new.status = 'checked_in' and new.checked_in_at is null then
      new.checked_in_at = now();
    elsif new.status = 'completed' and new.completed_at is null then
      new.completed_at = now();
      if new.checked_in_at is null then new.checked_in_at = now(); end if;
    elsif new.status = 'cancelled' and new.cancelled_at is null then
      new.cancelled_at = now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function bookings_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid;
  v_reason text;
begin
  v_actor := coalesce(
    nullif(current_setting('app.actor_id', true), '')::uuid,
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  );
  v_reason := nullif(current_setting('app.change_reason', true), '');

  if tg_op = 'INSERT' then
    insert into booking_status_history(booking_id, from_status, to_status, changed_by, reason)
    values (new.id, null, new.status, v_actor, v_reason);
    return new;
  end if;

  if new.status is distinct from old.status then
    update booking_resources
      set is_active = new.status in ('pending', 'confirmed', 'checked_in')
      where booking_id = new.id;
    insert into booking_status_history(booking_id, from_status, to_status, changed_by, reason)
    values (new.id, old.status, new.status, v_actor, v_reason);
  end if;
  return new;
end;
$$;

create trigger bookings_before_update before update on bookings
  for each row execute function bookings_before_update();
create trigger bookings_after_change after insert or update on bookings
  for each row execute function bookings_after_change();

-- ---------------------------------------------------------------------------
-- Auth: create profile on new auth user
-- ---------------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, email, full_name, role, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(coalesce(new.email, 'user'), '@', 1)),
    'staff',
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();
