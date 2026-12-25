-- Manual UPI: one live UTR per payment, bounded verification hold and atomic review.
-- Historical duplicates must be reviewed manually; never silently discard a payment.
do $$
begin
  if exists (
    select 1 from payments
    where method = 'upi' and reference is not null and btrim(reference) <> ''
      and status in ('pending_verification', 'verified', 'refunded')
    group by upper(btrim(reference)) having count(*) > 1
  ) then
    raise exception 'DUPLICATE_UPI_REFERENCES: reconcile historical references before this migration';
  end if;
end;
$$;

create unique index payments_live_upi_reference_idx
  on payments (upper(btrim(reference)))
  where method = 'upi' and reference is not null and btrim(reference) <> ''
    and status in ('pending_verification', 'verified', 'refunded');

insert into settings(key, value) values ('upi_verify_hold_minutes', '1440'::jsonb)
on conflict (key) do nothing;

-- All UPI submissions (including the optional creation-time UTR) use this gate.
-- A UTR is a claim, not proof of payment. It extends a *pending* booking only;
-- confirmed bookings never need a hold extension.
create function extend_pending_upi_hold() returns trigger
language plpgsql set search_path = public as $$
declare
  v_booking bookings%rowtype;
  v_until timestamptz;
begin
  if new.method <> 'upi' or new.status <> 'pending_verification' or new.booking_id is null then
    return new;
  end if;
  select * into v_booking from bookings where id = new.booking_id for update;
  if v_booking.status = 'pending' then
    if v_booking.expires_at <= now() or v_booking.starts_at <= now() then
      raise exception 'BOOKING_HOLD_EXPIRED';
    end if;
    v_until := least(v_booking.starts_at, now() + make_interval(
      mins => least(greatest(setting_int('upi_verify_hold_minutes', 1440), 30), 1440)
    ));
    update bookings set expires_at = greatest(v_booking.expires_at, v_until)
    where id = new.booking_id;
  end if;
  return new;
end;
$$;

create trigger extend_pending_upi_hold_before_insert
  before insert on payments for each row execute function extend_pending_upi_hold();
revoke all on function extend_pending_upi_hold() from public, anon, authenticated;

create or replace function admin_review_payment(
  p_payment_id uuid,
  p_action text,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_payment payments%rowtype;
  v_booking bookings%rowtype;
  v_actor uuid := auth.uid();
  v_note text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
  v_paid integer;
begin
  if not is_admin() then raise exception 'FORBIDDEN'; end if;

  select * into v_payment from payments where id = p_payment_id for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if v_payment.booking_id is not null then
    select * into v_booking from bookings where id = v_payment.booking_id for update;
  end if;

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
    if p_action = 'verify' and v_payment.method = 'upi'
       and v_booking.status = 'pending' and v_booking.expires_at > now() then
      select amount_paid_paise into v_paid from bookings where id = v_payment.booking_id;
      if v_paid >= v_booking.total_paise then
        perform set_config('app.actor_id', coalesce(v_actor::text, ''), true);
        perform set_config('app.change_reason', 'UPI payment verified by staff', true);
        update bookings set status = 'confirmed' where id = v_payment.booking_id;
        perform set_config('app.change_reason', '', true);
      end if;
    elsif p_action = 'reject' and v_booking.status = 'pending' then
      -- An invalid UTR must not reserve a station for the extended window.
      perform set_config('app.actor_id', coalesce(v_actor::text, ''), true);
      perform set_config('app.change_reason', 'UPI reference rejected by staff', true);
      update bookings set status = 'expired' where id = v_payment.booking_id;
      perform set_config('app.change_reason', '', true);
    end if;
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
