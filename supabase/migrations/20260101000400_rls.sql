-- ============================================================================
-- Row Level Security, grants & function execution privileges
-- ============================================================================

alter table settings enable row level security;
alter table site_content enable row level security;
alter table opening_hours enable row level security;
alter table closures enable row level security;
alter table zones enable row level security;
alter table zone_durations enable row level security;
alter table resources enable row level security;
alter table customers enable row level security;
alter table plans enable row level security;
alter table memberships enable row level security;
alter table promotions enable row level security;
alter table bookings enable row level security;
alter table booking_resources enable row level security;
alter table booking_status_history enable row level security;
alter table payments enable row level security;
alter table membership_transactions enable row level security;
alter table events enable row level security;
alter table event_registrations enable row level security;
alter table gallery_items enable row level security;
alter table contact_messages enable row level security;
alter table membership_enquiries enable row level security;
alter table profiles enable row level security;
alter table audit_logs enable row level security;
alter table rate_limits enable row level security;

-- ---------------------------------------------------------------------------
-- Public website reads (active / published rows only)
-- ---------------------------------------------------------------------------
create policy "Public can view active zones" on zones for select to anon, authenticated using (is_active);
create policy "Admins can view all zones" on zones for select to authenticated using (is_admin());
create policy "Owners manage zones" on zones for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view active durations" on zone_durations for select to anon, authenticated using (is_active);
create policy "Admins can view all durations" on zone_durations for select to authenticated using (is_admin());
create policy "Owners manage durations" on zone_durations for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view active resources" on resources for select to anon, authenticated using (is_active);
create policy "Admins can view all resources" on resources for select to authenticated using (is_admin());
create policy "Owners manage resources" on resources for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view active plans" on plans for select to anon, authenticated using (is_active);
create policy "Admins can view all plans" on plans for select to authenticated using (is_admin());
create policy "Owners manage plans" on plans for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view published events" on events for select to anon, authenticated using (status = 'published');
create policy "Admins can view all events" on events for select to authenticated using (is_admin());
create policy "Owners manage events" on events for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view published gallery" on gallery_items for select to anon, authenticated using (is_published);
create policy "Admins can view all gallery" on gallery_items for select to authenticated using (is_admin());
create policy "Owners manage gallery" on gallery_items for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view opening hours" on opening_hours for select to anon, authenticated using (true);
create policy "Owners manage opening hours" on opening_hours for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view site content" on site_content for select to anon, authenticated using (true);
create policy "Owners manage site content" on site_content for all to authenticated using (is_owner()) with check (is_owner());

create policy "Public can view settings" on settings for select to anon, authenticated using (true);
create policy "Owners manage settings" on settings for all to authenticated using (is_owner()) with check (is_owner());

-- ---------------------------------------------------------------------------
-- Admin-only tables (reads). Writes for operational tables go through RPCs.
-- ---------------------------------------------------------------------------
create policy "Public can view active promotions" on promotions for select to anon, authenticated using (is_active);
create policy "Admins can view promotions" on promotions for select to authenticated using (is_admin());
create policy "Owners manage promotions" on promotions for all to authenticated using (is_owner()) with check (is_owner());

create policy "Admins can view closures" on closures for select to authenticated using (is_admin());
create policy "Owners manage closures" on closures for all to authenticated using (is_owner()) with check (is_owner());

create policy "Admins can view customers" on customers for select to authenticated using (is_admin());

create policy "Admins can view memberships" on memberships for select to authenticated using (is_admin());
create policy "Admins can view membership transactions" on membership_transactions for select to authenticated using (is_admin());

create policy "Admins can view bookings" on bookings for select to authenticated using (is_admin());
create policy "Admins can view booking resources" on booking_resources for select to authenticated using (is_admin());
create policy "Admins can view booking history" on booking_status_history for select to authenticated using (is_admin());

create policy "Admins can view payments" on payments for select to authenticated using (is_admin());

create policy "Admins can view event registrations" on event_registrations for select to authenticated using (is_admin());
create policy "Admins can update event registrations" on event_registrations for update to authenticated using (is_admin()) with check (is_admin());

create policy "Admins can view contact messages" on contact_messages for select to authenticated using (is_admin());
create policy "Admins can update contact messages" on contact_messages for update to authenticated using (is_admin()) with check (is_admin());

create policy "Admins can view membership enquiries" on membership_enquiries for select to authenticated using (is_admin());
create policy "Admins can update membership enquiries" on membership_enquiries for update to authenticated using (is_admin()) with check (is_admin());

-- Profiles: a user can read their own; owner can read/manage profiles.
create policy "Users can view own profile" on profiles for select to authenticated using (id = auth.uid());
create policy "Owners can view all profiles" on profiles for select to authenticated using (is_owner());
create policy "Owners can update profiles" on profiles for update to authenticated using (is_owner()) with check (is_owner());

-- Audit logs are owner-only.
create policy "Owners can view audit logs" on audit_logs for select to authenticated using (is_owner());

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on
  zones, zone_durations, resources, plans, promotions, events, gallery_items,
  opening_hours, closures, site_content, settings, profiles
  to authenticated;
grant update on event_registrations, contact_messages, membership_enquiries to authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- Functions: deny by default, then allow explicit entry points.
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from anon, authenticated;

grant execute on function is_admin() to anon, authenticated;
grant execute on function is_owner() to anon, authenticated;

grant execute on function admin_create_booking(jsonb) to authenticated;
grant execute on function admin_update_booking_status(uuid, text, text) to authenticated;
grant execute on function admin_unlink_membership(uuid) to authenticated;
grant execute on function admin_reschedule_booking(uuid, jsonb) to authenticated;
grant execute on function admin_record_payment(uuid, integer, text, text, text) to authenticated;
grant execute on function admin_review_payment(uuid, text, text) to authenticated;
grant execute on function admin_activate_membership(jsonb) to authenticated;
grant execute on function admin_renew_membership(uuid, text, text, text) to authenticated;
grant execute on function admin_adjust_membership(uuid, integer, text) to authenticated;
grant execute on function admin_update_membership_status(uuid, text) to authenticated;
grant execute on function admin_update_customer(uuid, jsonb) to authenticated;
grant execute on function admin_run_maintenance() to authenticated;

grant execute on all functions in schema public to service_role;
