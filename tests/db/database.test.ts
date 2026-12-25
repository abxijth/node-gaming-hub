import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool, type PoolClient } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OWNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const STAFF_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const PLAIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

const ZONE = {
  pc: '11111111-1111-4111-8111-111111111101',
  console: '11111111-1111-4111-8111-111111111102',
  sim: '11111111-1111-4111-8111-111111111104',
};

const DURATION = {
  pc60: '22222222-2222-4222-8222-222222222101',
  console60: '22222222-2222-4222-8222-222222222102',
  sim20: '22222222-2222-4222-8222-222222222104',
};

const PLAN = {
  starter: '33333333-3333-4333-8333-333333333101',
  pro: '33333333-3333-4333-8333-333333333102',
  elite: '33333333-3333-4333-8333-333333333103',
};

const BOOTSTRAP_SQL = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select on storage.objects to anon;
grant select, insert, update, delete on storage.objects to authenticated;
grant all on storage.objects to service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;
`;

let pg: EmbeddedPostgres;
let pool: Pool;
let tempDir: string;

type Role = 'postgres' | 'anon' | 'authenticated' | 'service_role';

function istDateKey(offsetDays: number): string {
  const shifted = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function istSlot(dateKey: string, time: string): string {
  return new Date(`${dateKey}T${time}:00+05:30`).toISOString();
}

/** A slot two days ahead at 20:00 IST: always open, aligned and outside happy hours. */
function futureSlot(offsetDays = 2, time = '20:00'): string {
  return istSlot(istDateKey(offsetDays), time);
}

function bookingPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    zone_id: ZONE.pc,
    duration_id: DURATION.pc60,
    players: 1,
    starts_at: futureSlot(),
    name: 'Asha Rao',
    phone: '9876543210',
    email: 'asha@example.com',
    payment_method: 'pay_at_venue',
    customer_notes: '',
    membership_code: '',
    idempotency_key: `test-${crypto.randomUUID()}`,
    ...overrides,
  };
}

async function runAs<T>(
  role: Role,
  userId: string | null,
  fn: (client: PoolClient) => Promise<T>,
  options: { commit?: boolean } = {},
): Promise<T> {
  const { commit = true } = options;
  const client = await pool.connect();
  try {
    await client.query('begin');
    if (role !== 'postgres') await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? '']);
    const result = await fn(client);
    await client.query(commit ? 'commit' : 'rollback');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function expectDbError(promise: Promise<unknown>, codeFragment: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    expect(message).toContain(codeFragment);
    return;
  }
  throw new Error(`Expected database error containing "${codeFragment}", but the statement succeeded.`);
}

async function createOnlineBooking(payload: Record<string, unknown>, role: Role = 'service_role'): Promise<any> {
  return runAs(role, null, async (client) => {
    const result = await client.query('select create_online_booking($1::jsonb) as booking', [JSON.stringify(payload)]);
    return result.rows[0].booking;
  });
}

async function resetOperationalData(): Promise<void> {
  await pool.query(`
    truncate table
      booking_resources, booking_status_history, bookings, payments, membership_transactions,
      memberships, customers, event_registrations, events, gallery_items, contact_messages,
      membership_enquiries, closures, audit_logs, rate_limits
    restart identity cascade
  `);
  await pool.query('delete from auth.users where id = any($1::uuid[])', [[OWNER_ID, STAFF_ID, PLAIN_ID]]);
  await pool.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
      ($1, 'owner@test.local', '{"full_name":"Owner"}'),
      ($2, 'staff@test.local', '{"full_name":"Staff"}'),
      ($3, 'plain@test.local', '{"full_name":"Plain"}')`,
    [OWNER_ID, STAFF_ID, PLAIN_ID],
  );
  await pool.query("update profiles set role = 'owner', is_active = true where id = $1", [OWNER_ID]);
  await pool.query("update profiles set role = 'staff', is_active = true where id = $1", [STAFF_ID]);
  await pool.query("update profiles set role = 'staff', is_active = false where id = $1", [PLAIN_ID]);
}

async function insertCustomer(): Promise<string> {
  const result = await pool.query(
    "insert into customers (name, phone, email) values ('Asha Rao', '9876543210', 'asha@example.com') returning id",
  );
  return result.rows[0].id;
}

async function activateMembership(
  planId: string = PLAN.pro,
  phone = '9876543210',
): Promise<any> {
  return runAs('authenticated', STAFF_ID, async (client) => {
    const result = await client.query('select admin_activate_membership($1::jsonb) as membership', [
      JSON.stringify({
        customer_name: 'Asha Rao',
        phone,
        email: 'asha@example.com',
        plan_id: planId,
        payment_method: 'cash',
        notes: 'Test activation',
      }),
    ]);
    return result.rows[0].membership;
  });
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join('/tmp/opencode', 'ngh-db-test-'));
  const port = 54341 + Math.floor(Math.random() * 400);
  pg = new EmbeddedPostgres({
    databaseDir: tempDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    onLog: () => undefined,
    onError: () => undefined,
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('ngh_test');
  pool = new Pool({
    host: 'localhost',
    port,
    user: 'postgres',
    password: 'postgres',
    database: 'ngh_test',
    max: 12,
  });
  await pool.query(BOOTSTRAP_SQL);
  const migrationsDir = path.resolve('supabase/migrations');
  for (const file of fs.readdirSync(migrationsDir).sort()) {
    await pool.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
  }
  await pool.query(fs.readFileSync(path.resolve('supabase/seed.sql'), 'utf8'));
  await pool.query(`
    insert into zones (id, slug, name, min_players, max_players, players_per_resource)
    values ('${ZONE.pc}', 'test-pc', 'Test stations', 1, 5, 1);
    insert into resources (zone_id, code, name)
    select '${ZONE.pc}', 'PC-0' || n, 'Test station ' || n from generate_series(1, 5) n;
    insert into zone_durations (id, zone_id, minutes, price_paise, label) values
      ('${DURATION.pc60}', '${ZONE.pc}', 60, 10000, '1 hour'),
      ('${DURATION.console60}', '${ZONE.console}', 60, 15000, '1 hour'),
      ('${DURATION.sim20}', '${ZONE.sim}', 20, 25000, '20 minutes');
  `);
});

afterAll(async () => {
  await pool?.end();
  await pg?.stop();
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await resetOperationalData();
});

describe('booking SMS consent and idempotency', () => {
  it('queues the approved payment method only with explicit consent, once per online booking', async () => {
    const venuePayload = bookingPayload({ sms_opt_in: true });
    const venue = await createOnlineBooking(venuePayload);
    expect(venue.payment_method).toBe('pay_at_venue');
    await createOnlineBooking(venuePayload); // same idempotency key, no second SMS
    const upi = await createOnlineBooking(bookingPayload({
      payment_method: 'upi', sms_opt_in: true, starts_at: futureSlot(3),
    }));
    const optOut = await createOnlineBooking(bookingPayload({
      sms_opt_in: false, starts_at: futureSlot(4),
    }));
    const jobs = (await pool.query(
      'select booking_id, phone, payment_method, status from booking_sms_notifications order by payment_method',
    )).rows;
    expect(jobs).toHaveLength(2);
    expect(jobs).toContainEqual({
      booking_id: venue.id, phone: '9876543210', payment_method: 'pay_at_venue', status: 'queued',
    });
    expect(jobs).toContainEqual({
      booking_id: upi.id, phone: '9876543210', payment_method: 'upi', status: 'queued',
    });
    expect(jobs.some((job) => job.booking_id === optOut.id)).toBe(false);
  });

  it('does not expose the SMS outbox to customers or staff', async () => {
    await createOnlineBooking(bookingPayload({ sms_opt_in: true }));
    for (const role of ['anon', 'authenticated'] as const) {
      await expectDbError(runAs(role, role === 'authenticated' ? STAFF_ID : null,
        (client) => client.query('select * from booking_sms_notifications')), 'permission denied');
    }
    const serviceResult = await runAs('service_role', null,
      (client) => client.query('select count(*)::int as count from booking_sms_notifications'));
    expect(serviceResult.rows[0].count).toBe(1);
  });
});

describe('game catalogue pricing', () => {
  const gameId = 'fd4817d2-83b8-445a-9503-720367483601';
  const fixture = () => fs.readFileSync(path.resolve('supabase/fixtures/lounge_pricing.sql'), 'utf8');

  it('uses the same premium rate online and at Reception, and stores the amount and title', async () => {
    await runAs('postgres', null, async (client) => {
      await client.query(fixture());
      await client.query("update games set status = 'available' where id = $1", [gameId]);
      const { rows: [duration] } = await client.query(
        'select id from zone_durations where zone_id = $1 and minutes = 30', [ZONE.console],
      );
      const options = { zone_id: ZONE.console, duration_id: duration.id, game_id: gameId, players: 2, extra_controllers: 0 };
      const start = futureSlot();
      await client.query('set local role service_role');
      const { rows: [online] } = await client.query('select create_online_booking($1) as booking', [
        bookingPayload({ ...options, starts_at: start, expected_total_paise: 31800 }),
      ]);
      expect(online.booking).toMatchObject({
        game_title: 'Grand Theft Auto VI', total_paise: 31800, unit_count: 1, extra_controllers: 1, controller_charge_paise: 6000,
      });

      await client.query('set local role authenticated');
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [STAFF_ID]);
      const { rows: [desk] } = await client.query(
        'select admin_quote_walk_in($1,$2,2,$3,null,null,$4,0) as quote',
        [ZONE.console, duration.id, start, gameId],
      );
      expect(desk.quote.due_paise).toBe(31800);
      const { rows: [reserved] } = await client.query(
        'select admin_checkout_walk_in($1,$2,31800,false) as booking',
        [{ ...options, starts_at: start, name: 'Desk Preview', payment_method: 'cash', payment_confirmed: true },
          crypto.randomUUID()],
      );
      expect(reserved.booking).toMatchObject({ total_paise: 31800, amount_paid_paise: 31800, game_id: gameId });

      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [OWNER_ID]);
      await client.query(
        `update games set title = 'Updated game title', rates_paise = '{"30":15900}' where id = $1`, [gameId],
      );
      const { rows: [moved] } = await client.query('select admin_reschedule_booking($1,$2) as booking', [
        online.booking.id, { starts_at: futureSlot(3) },
      ]);
      expect(moved.booking).toMatchObject({ total_paise: 31800, game_title: 'Grand Theft Auto VI' });

      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [STAFF_ID]);
      expect((await client.query('delete from games where id = $1', [gameId])).rowCount).toBe(0);
      await client.query("select set_config('request.jwt.claim.sub', $1, true)", [OWNER_ID]);
      expect((await client.query('delete from games where id = $1', [gameId])).rowCount).toBe(1);

      const { rows: [afterDelete] } = await client.query('select admin_reschedule_booking($1,$2) as booking', [
        online.booking.id, { starts_at: futureSlot(4) },
      ]);
      expect(afterDelete.booking).toMatchObject({ game_id: null, total_paise: 31800, game_title: 'Grand Theft Auto VI' });
      const { rows: [paidBooking] } = await client.query(
        'select game_id, total_paise, amount_paid_paise from bookings where id = $1', [reserved.booking.id],
      );
      expect(paidBooking).toMatchObject({ game_id: null, total_paise: 31800, amount_paid_paise: 31800 });
      await client.query('savepoint deleted_game');
      await expectDbError(client.query('select admin_reschedule_booking($1,$2)', [
        online.booking.id, { players: 1 },
      ]), 'GAME_UNAVAILABLE');
      await client.query('rollback to savepoint deleted_game');
    }, { commit: false });
  });

  it('rejects premium-only lengths at standard rates and refuses to quote coming-soon games', async () => {
    await runAs('postgres', null, async (client) => {
      await client.query(fixture());
      await client.query("insert into games (zone_id, title) values ($1, 'Hidden test game')", [ZONE.console]);
      await client.query('set local role anon');
      const { rows: visibleGames } = await client.query('select title from games');
      expect(visibleGames).toEqual([{ title: 'Grand Theft Auto VI' }]);
      await client.query('reset role');

      const { rows: [sim] } = await client.query(
        'select public_get_availability($1, $2, 10, 1) as availability', [ZONE.sim, istDateKey(2)],
      );
      expect(sim.availability.duration_minutes).toBe(10);
      expect(sim.availability.slots.some((slot: { available: boolean }) => slot.available)).toBe(true);

      const { rows: [duration] } = await client.query(
        'select id from zone_durations where zone_id = $1 and minutes = 15', [ZONE.console],
      );
      const quote = (game: string | null) => client.query('select get_booking_quote($1,$2,1,$3,$4,0)', [
        ZONE.console, duration.id, futureSlot(), game,
      ]);
      await client.query('savepoint invalid_length');
      await expectDbError(quote(null), 'DURATION_NOT_FOUND');
      await client.query('rollback to savepoint invalid_length');
      await expectDbError(quote(gameId), 'GAME_UNAVAILABLE');
      await client.query('rollback to savepoint invalid_length');
    }, { commit: false });
  });
});

describe('lounge catalogue', () => {
  it('publishes three PlayStation setups and one sim rig', async () => {
    const { rows } = await runAs('anon', null, (client) => client.query(`
      select z.name, count(r.id)::int as setups
      from zones z
      join resources r on r.zone_id = z.id
      where z.slug <> 'test-pc'
      group by z.name
      order by z.name
    `));
    expect(rows).toEqual([{ name: 'PlayStation', setups: 3 }, { name: 'Sim racing', setups: 1 }]);
  });
});

describe('reception checkout', () => {
  const submit = (key: string, payload: Record<string, unknown>, amount: number, actor = STAFF_ID) =>
    runAs('authenticated', actor, async (client) =>
      (await client.query('select admin_checkout_walk_in($1, $2, $3, false) as booking', [
        JSON.stringify(payload), key, amount,
      ])).rows[0].booking,
    );

  function deskPayload(overrides: Record<string, unknown> = {}) {
    return {
      zone_id: ZONE.console,
      duration_id: DURATION.console60,
      starts_at: futureSlot(),
      name: 'Desk customer',
      players: 1,
      payment_method: 'cash',
      payment_confirmed: true,
      ...overrides,
    };
  }

  it('quotes the actual setup price and records payment and allocation only once', async () => {
    const payload = deskPayload();
    const quote = await runAs('authenticated', STAFF_ID, async (client) =>
      (await client.query('select admin_quote_walk_in($1, $2, $3, $4) as quote', [
        payload.zone_id, payload.duration_id, payload.players, payload.starts_at,
      ])).rows[0].quote,
    );
    expect(quote).toMatchObject({ due_paise: 15000, available_stations: 3, unit_count: 1 });
    const key = crypto.randomUUID();
    const booking = await submit(key, payload, 15000);
    expect(booking).toMatchObject({ source: 'walk_in', status: 'confirmed', payment_status: 'paid', amount_paid_paise: 15000 });
    expect(booking.resources).toHaveLength(1);
    expect((await submit(key, payload, 15000)).id).toBe(booking.id);
    const { rows } = await pool.query('select amount_paise from payments where booking_id = $1', [booking.id]);
    expect(rows).toEqual([{ amount_paise: 15000 }]);
    await expectDbError(submit(key, payload, 15000, OWNER_ID), 'FORBIDDEN');
  });

  it('rejects stale prices, unconfirmed payments and inactive staff without writing records', async () => {
    await expectDbError(submit(crypto.randomUUID(), deskPayload(), 14000), 'PRICE_CHANGED');
    await expectDbError(submit(crypto.randomUUID(), deskPayload({ payment_confirmed: false }), 15000), 'PAYMENT_NOT_CONFIRMED');
    await expectDbError(submit(crypto.randomUUID(), deskPayload(), 15000, PLAIN_ID), 'FORBIDDEN');
    expect((await pool.query('select count(*)::int as count from bookings')).rows[0].count).toBe(0);
    expect((await pool.query('select count(*)::int as count from payments')).rows[0].count).toBe(0);
  });

  it('never records payment for a checkout that loses the last station', async () => {
    const payload = deskPayload({ zone_id: ZONE.sim, duration_id: DURATION.sim20, players: 1 });
    const results = await Promise.allSettled([
      submit(crypto.randomUUID(), payload, 25000),
      submit(crypto.randomUUID(), payload, 25000, OWNER_ID),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: { message: 'SLOT_UNAVAILABLE' } });
    expect((await pool.query('select count(*)::int as count from payments')).rows[0].count).toBe(1);
  });

  it('uses membership minutes at check-in and never records a cash payment for the session', async () => {
    const member = await activateMembership();
    const payload = deskPayload({ membership_code: member.member_code, phone: '9876543210', payment_confirmed: false });
    await expectDbError(submit(crypto.randomUUID(), { ...payload, players: 2 }, 0), 'MEMBERSHIP_CONTROLLERS');
    const booking = await submit(crypto.randomUUID(), payload, 0);
    expect(booking).toMatchObject({
      payment_method: 'membership', membership_id: member.id, membership_minutes: 60, membership_deducted: false,
    });
    expect((await pool.query('select amount_paise from payments where booking_id = $1', [booking.id])).rows).toEqual([]);
    await expectDbError(submit(crypto.randomUUID(), { ...payload, phone: '9876543211' }, 0), 'MEMBERSHIP_INVALID');
    await expectDbError(runAs('authenticated', STAFF_ID, (client) =>
      client.query('select admin_check_in_at_reception($1)', [booking.id])), 'CHECK_IN_WINDOW');
    await pool.query("update bookings set starts_at = now() - interval '1 minute', ends_at = now() + interval '59 minutes' where id = $1", [booking.id]);
    await runAs('authenticated', STAFF_ID, async (client) => {
      const { rows } = await client.query('select admin_check_in_at_reception($1) as booking', [booking.id]);
      expect(rows[0].booking).toMatchObject({ status: 'checked_in', payment_status: 'paid', membership_deducted: true });
    });
  });

  it('allows unpaid reservations but rejects immediate handover without payment', async () => {
    const payload = deskPayload({ payment_method: 'pay_at_venue', payment_confirmed: false });
    const booking = await submit(crypto.randomUUID(), payload, 15000);
    expect(booking).toMatchObject({ status: 'confirmed', payment_status: 'unpaid', amount_paid_paise: 0 });
    await runAs('authenticated', STAFF_ID, async (client) => {
      // Use the transaction clock; this check occurs before allocating a station.
      await expectDbError(client.query(`select admin_checkout_walk_in(
        $1::jsonb || jsonb_build_object('starts_at', now()), $2, 15000, true
      )`, [JSON.stringify(payload), crypto.randomUUID()]), 'INVALID_PAYMENT');
    }, { commit: false });
  });

  it('reflects a paid assignment and its collection in the reception records', async () => {
    await runAs('authenticated', STAFF_ID, async (client) => {
      const date = istDateKey(0);
      const payload = deskPayload({ starts_at: futureSlot(1), payment_reference: 'RECEPTION-SMOKE' });
      const { rows } = await client.query('select admin_checkout_walk_in($1, $2, $3, false) as booking', [
        JSON.stringify(payload), crypto.randomUUID(), 15000,
      ]);
      expect(rows[0].booking.status).toBe('confirmed');
      await client.query("select admin_update_booking_status($1, 'checked_in')", [rows[0].booking.id]);
      const snapshot = (await client.query('select admin_reception_snapshot() as response')).rows[0].response;
      expect(snapshot.bookings).toContainEqual(expect.objectContaining({ id: rows[0].booking.id, status: 'checked_in' }));
      const collections = (await client.query('select admin_daily_collections($1) as response', [date])).rows[0].response;
      expect(collections).toMatchObject({ count: 1, total_paise: 15000, methods: [{ method: 'cash', amount_paise: 15000 }] });
      const history = (await client.query("select admin_payment_ledger('history', $1, 'RECEPTION-SMOKE') as response", [date])).rows[0].response;
      expect(history).toMatchObject({ count: 1, rows: [{ booking_id: rows[0].booking.id }] });
      const matches = await client.query('select id from admin_search_bookings($1)', ['desk customer']);
      expect(matches.rows).toEqual([{ id: rows[0].booking.id }]);
    }, { commit: false });
  });
});

describe('pricing engine', () => {
  it('prices multi-station zones and applies happy hours only in the IST window', async () => {
    await runAs('postgres', null, async (client) => {
      const quote = async (zone_id: string, duration_id: string, players: number, starts_at: string) =>
        (await client.query('select get_booking_quote($1,$2,$3,$4) as q', [zone_id, duration_id, players, starts_at]))
          .rows[0].q;

      // Monday 17:30 IST — inside happy hours (Mon-Fri 17:00-19:00).
      const pcOne = await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-21T12:00:00Z');
      expect(pcOne).toMatchObject({
        unit_count: 1,
        unit_price_paise: 10000,
        subtotal_paise: 10000,
        discount_paise: 1000,
        total_paise: 9000,
        promotion_name: 'Happy Hours',
      });

      const pcFive = await quote(ZONE.pc, DURATION.pc60, 5, '2026-12-21T12:00:00Z');
      expect(pcFive).toMatchObject({ unit_count: 5, subtotal_paise: 50000, discount_paise: 5000, total_paise: 45000 });

      // Exactly 17:00 IST is included, exactly 19:00 IST is excluded.
      expect((await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-21T11:30:00Z')).discount_paise).toBe(1000);
      expect((await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-21T13:30:00Z')).discount_paise).toBe(0);

      // Saturday 17:30 IST — no happy hours.
      const pcSaturday = await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-19T12:00:00Z');
      expect(pcSaturday).toMatchObject({ subtotal_paise: 10000, discount_paise: 0, total_paise: 10000 });
      expect(pcSaturday.promotion_name).toBeNull();

      // Two people pay two player rates while sharing one station.
      const consoleTwo = await quote(ZONE.console, DURATION.console60, 2, '2026-12-19T12:00:00Z');
      expect(consoleTwo).toMatchObject({ unit_count: 1, extra_controllers: 1, subtotal_paise: 30000, discount_paise: 0, total_paise: 30000 });

      // VR is a 20-minute session for one player.
      const vr = await quote(ZONE.sim, DURATION.sim20, 1, '2026-12-19T12:00:00Z');
      expect(vr).toMatchObject({
        duration_minutes: 20,
        unit_count: 1,
        subtotal_paise: 25000,
        discount_paise: 0,
        total_paise: 25000,
      });
    });
  });

  it('enforces player limits and zone/duration consistency', async () => {
    await expectDbError(
      runAs('postgres', null, (c) => c.query('select get_booking_quote($1,$2,3,$3)', [ZONE.console, DURATION.console60, '2026-12-19T12:00:00Z'])),
      'INVALID_PLAYERS',
    );
    await expectDbError(
      runAs('postgres', null, (c) => c.query('select get_booking_quote($1,$2,2,$3)', [ZONE.sim, DURATION.sim20, '2026-12-19T12:00:00Z'])),
      'INVALID_PLAYERS',
    );
    await expectDbError(
      runAs('postgres', null, (c) => c.query('select get_booking_quote($1,$2,1,$3)', [ZONE.console, DURATION.pc60, '2026-12-19T12:00:00Z'])),
      'DURATION_NOT_FOUND',
    );
  });

  it('applies only the single best promotion and respects caps, minimums and dates', async () => {
    await runAs(
      'postgres',
      null,
      async (client) => {
        const quote = async (zone_id: string, duration_id: string, players: number, starts_at: string) =>
          (await client.query('select get_booking_quote($1,$2,$3,$4) as q', [zone_id, duration_id, players, starts_at]))
            .rows[0].q;

        // Fixed offers beat happy hours when larger; two fixed offers never stack.
        await client.query(
          `insert into promotions (name, discount_type, discount_value, min_players, sort_order) values
            ('Flat 25', 'fixed', 2500, 1, 10),
            ('Flat 15', 'fixed', 1500, 1, 11)`,
        );
        const monday = await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-21T12:00:00Z');
        expect(monday).toMatchObject({ subtotal_paise: 10000, discount_paise: 2500, total_paise: 7500, promotion_name: 'Flat 25' });
        await client.query("delete from promotions where name in ('Flat 25', 'Flat 15')");

        // Percentage offer capped at max_discount_paise.
        await client.query(
          `insert into promotions (name, discount_type, discount_value, min_players, max_discount_paise, days_of_week, sort_order)
           values ('Half off cap', 'percent', 50, 1, 4000, array[6]::smallint[], 20)`,
        );
        const saturday = await quote(ZONE.pc, DURATION.pc60, 1, '2026-12-19T12:00:00Z');
        expect(saturday).toMatchObject({ subtotal_paise: 10000, discount_paise: 4000, total_paise: 6000, promotion_name: 'Half off cap' });

        // Minimum players and minimum subtotal gating.
        await client.query(
          `insert into promotions (name, discount_type, discount_value, min_players, min_subtotal_paise, sort_order)
           values ('Squad four', 'percent', 20, 4, 15000, 30)`,
        );
        const consoleTwo = await quote(ZONE.console, DURATION.console60, 2, '2026-12-19T12:00:00Z');
        expect(consoleTwo.discount_paise).toBe(4000); // only 'Half off cap' (Sat) applies to 2 players
        const pcFour = await quote(ZONE.pc, DURATION.pc60, 4, '2026-12-19T12:00:00Z');
        expect(pcFour).toMatchObject({ subtotal_paise: 40000, discount_paise: 8000, promotion_name: 'Squad four' });
        await client.query("delete from promotions where name in ('Half off cap', 'Squad four')");

        // Date validity window.
        await client.query(
          `insert into promotions (name, discount_type, discount_value, min_players, starts_on, ends_on, sort_order)
           values ('December only', 'fixed', 1200, 1, '2026-12-01', '2026-12-31', 40)`,
        );
        const december = await quote(ZONE.console, DURATION.console60, 2, '2026-12-19T12:00:00Z');
        expect(december).toMatchObject({ discount_paise: 1200, promotion_name: 'December only' });
        const january = await quote(ZONE.console, DURATION.console60, 2, '2027-01-02T12:00:00Z');
        expect(january.discount_paise).toBe(0);
      },
      { commit: false },
    );
  });
});

describe('availability, hours and closures', () => {
  it('returns real resource availability and enforces the booking horizon', async () => {
    const availableDate = istDateKey(2);
    const availability = await runAs('service_role', null, async (client) => {
      const result = await client.query('select public_get_availability($1,$2,$3,$4) as a', [
        ZONE.pc,
        availableDate,
        60,
        2,
      ]);
      return result.rows[0].a;
    });
    expect(availability.closed).toBe(false);
    expect(availability.units_required).toBe(2);
    expect(availability.slots.length).toBeGreaterThan(0);
    const slot = availability.slots.find((s: any) => new Date(s.starts_at).toISOString() === futureSlot(2, '20:00'));
    expect(slot).toBeTruthy();
    expect(slot.available).toBe(true);
    expect(slot.units_available).toBe(5);

    const farDate = istDateKey(20);
    const farAvailability = await runAs('service_role', null, async (client) => {
      const result = await client.query('select public_get_availability($1,$2,$3,$4) as a', [
        ZONE.pc,
        farDate,
        60,
        1,
      ]);
      return result.rows[0].a;
    });
    expect(farAvailability.reason).toContain('beyond the online booking window');
    expect(farAvailability.slots.every((s: any) => s.available === false)).toBe(true);

    await expectDbError(
      createOnlineBooking(bookingPayload({ starts_at: futureSlot(20), idempotency_key: 'far-horizon' })),
      'SLOT_UNAVAILABLE',
    );
  });

  it('blocks closed days, unaligned starts, outside-hours and out-of-window times', async () => {
    const day = istDateKey(2);
    const dow = new Date(`${day}T12:00:00+05:30`).getUTCDay();
    // Compute IST day of week explicitly.
    const istDow = new Date(`${day}T12:00:00+05:30`).getDay();

    await runAs(
      'postgres',
      null,
      async (client) => {
        await client.query('update opening_hours set is_closed = true where day_of_week = $1', [istDow]);
        await client.query('set local role service_role');
        const availability = (
          await client.query('select public_get_availability($1,$2,$3,$4) as a', [ZONE.pc, day, 60, 1])
        ).rows[0].a;
        expect(availability.closed).toBe(true);
        expect(availability.reason).toContain('Closed');
      },
      { commit: false },
    );
    void dow;

    await runAs(
      'postgres',
      null,
      async (client) => {
        await client.query('update opening_hours set is_closed = true where day_of_week = $1', [istDow]);
        await client.query('set local role service_role');
        await client.query('select set_config($1, $2, true)', [
          'test.expected',
          'VENUE_CLOSED',
        ]);
        await expectDbError(
          client.query('select create_online_booking($1::jsonb)', [
            JSON.stringify(bookingPayload({ starts_at: futureSlot(2, '20:00'), idempotency_key: 'closed-day' })),
          ]),
          'VENUE_CLOSED',
        );
      },
      { commit: false },
    );

    // 03:00 IST is outside opening hours on every day.
    await expectDbError(
      createOnlineBooking(bookingPayload({ starts_at: futureSlot(2, '03:00'), idempotency_key: 'outside-hours' })),
      'OUTSIDE_OPENING_HOURS',
    );
    // 20:15 is not aligned to the 30-minute slot grid.
    await expectDbError(
      createOnlineBooking(bookingPayload({ starts_at: futureSlot(2, '20:15'), idempotency_key: 'unaligned' })),
      'INVALID_SLOT',
    );
    // Past/too-soon start (booked for 5 minutes from now is checked by notice; outside hours first, so use today at 20:00 only if past).
    const pastDate = istDateKey(-1);
    await expectDbError(
      createOnlineBooking(
        bookingPayload({ starts_at: istSlot(pastDate, '20:00'), idempotency_key: 'past-slot' }),
      ),
      'SLOT_UNAVAILABLE',
    );
  });

  it('applies venue-wide and resource-specific closures to availability and bookings', async () => {
    const day = istDateKey(2);
    const start = futureSlot(2, '20:00');
    const end = istSlot(day, '21:00');

    await pool.query(
      `insert into closures (title, reason, time_range, is_active) values ('Maintenance', 'Test', tstzrange($1,$2,'[)'), true)`,
      [start, end],
    );
    const venueAvailability = await runAs('service_role', null, async (client) => {
      const result = await client.query('select public_get_availability($1,$2,$3,$4) as a', [ZONE.pc, day, 60, 1]);
      return result.rows[0].a;
    });
    const blockedSlot = venueAvailability.slots.find((s: any) => new Date(s.starts_at).toISOString() === start);
    expect(blockedSlot.units_available).toBe(0);
    expect(blockedSlot.available).toBe(false);
    await expectDbError(
      createOnlineBooking(bookingPayload({ starts_at: start, idempotency_key: 'venue-closure' })),
      'VENUE_CLOSED',
    );

    await pool.query('truncate table closures');
    const pc1 = (await pool.query("select id from resources where zone_id = $1 and code = 'PC-01'", [ZONE.pc])).rows[0].id;
    await pool.query(
      `insert into closures (title, time_range, resource_id, is_active) values ('PC-01 service', tstzrange($1,$2,'[)'), $3, true)`,
      [start, end, pc1],
    );
    const resourceAvailability = await runAs('service_role', null, async (client) => {
      const result = await client.query('select public_get_availability($1,$2,$3,$4) as a', [ZONE.pc, day, 60, 2]);
      return result.rows[0].a;
    });
    const reducedSlot = resourceAvailability.slots.find((s: any) => new Date(s.starts_at).toISOString() === start);
    expect(reducedSlot.units_available).toBe(4);
    expect(reducedSlot.available).toBe(true);
  });
});

describe('booking creation, allocation and concurrency', () => {
  it('creates pending online bookings with resource allocation and valid UPI payment state', async () => {
    const booking = await createOnlineBooking(
      bookingPayload({ players: 2, payment_method: 'upi', upi_reference: 'UTR987654' }),
    );
    expect(booking.status).toBe('pending');
    expect(booking.source).toBe('online');
    expect(booking.players).toBe(2);
    expect(booking.unit_count).toBe(2);
    expect(booking.subtotal_paise).toBe(20000);
    expect(booking.total_paise).toBe(20000);
    expect(booking.payment_method).toBe('upi');
    expect(booking.payment_status).toBe('pending_verification');
    expect(booking.balance_paise).toBe(20000);
    expect(booking.resources).toHaveLength(2);
    expect(booking.expires_at).toBeTruthy();
    expect(new Date(booking.expires_at).getTime()).toBeGreaterThan(Date.now());

    const payment = await pool.query(
      'select status, amount_paise, reference, method from payments where booking_id = $1',
      [booking.id],
    );
    expect(payment.rows).toEqual([
      { status: 'pending_verification', amount_paise: 20000, reference: 'UTR987654', method: 'upi' },
    ]);

    const audit = await pool.query("select action, entity_type from audit_logs where entity_id = $1", [booking.id]);
    expect(audit.rows.some((row) => row.action === 'booking.created')).toBe(true);
  });

  it('uses idempotency keys safely and rejects mismatched phone reuse', async () => {
    const key = 'idem-fixed-key';
    const first = await createOnlineBooking(bookingPayload({ idempotency_key: key }));
    const second = await createOnlineBooking(bookingPayload({ idempotency_key: key }));
    expect(second.id).toBe(first.id);
    await expectDbError(
      createOnlineBooking(bookingPayload({ idempotency_key: key, phone: '9123456780' })),
      'INVALID_INPUT',
    );
  });

  it('allows overlapping bookings on different stations but never oversells a zone', async () => {
    const first = await createOnlineBooking(bookingPayload({ players: 1, idempotency_key: 'overlap-1' }));
    const second = await createOnlineBooking(
      bookingPayload({ players: 4, phone: '9123456780', idempotency_key: 'overlap-2' }),
    );
    expect(second.id).not.toBe(first.id);
    expect(second.resources).toHaveLength(4);
    const assigned = new Set([...first.resources, ...second.resources].map((r: any) => r.id));
    expect(assigned.size).toBe(5);

    await expectDbError(
      createOnlineBooking(bookingPayload({ players: 1, phone: '9234567890', idempotency_key: 'oversell' })),
      'SLOT_UNAVAILABLE',
    );

    // A different zone at the same time is unaffected.
    const consoleBooking = await createOnlineBooking(
      bookingPayload({
        zone_id: ZONE.console,
        duration_id: DURATION.console60,
        players: 2,
        phone: '9345678901',
        idempotency_key: 'console-same-time',
      }),
    );
    expect(consoleBooking.status).toBe('pending');
    expect(consoleBooking.total_paise).toBe(30000);
  });

  it('serialises concurrent attempts for the same resource and lets exactly one succeed', async () => {
    const clientA = await pool.connect();
    const clientB = await pool.connect();
    try {
      await clientA.query('set role service_role');
      await clientB.query('set role service_role');
      const payloadA = bookingPayload({ players: 5, phone: '9876543210', idempotency_key: 'race-a' });
      const payloadB = bookingPayload({ players: 5, phone: '9123456780', idempotency_key: 'race-b' });
      const results = await Promise.allSettled([
        clientA.query('select create_online_booking($1::jsonb) as b', [JSON.stringify(payloadA)]),
        clientB.query('select create_online_booking($1::jsonb) as b', [JSON.stringify(payloadB)]),
      ]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(String((rejected[0] as PromiseRejectedResult).reason?.message)).toContain('SLOT_UNAVAILABLE');
    } finally {
      await clientA.query('reset role').catch(() => undefined);
      await clientB.query('reset role').catch(() => undefined);
      clientA.release();
      clientB.release();
    }

    const activeRows = await pool.query(
      `select br.resource_id, count(*)::int as n
       from booking_resources br
       where br.is_active
       group by br.resource_id`,
    );
    expect(activeRows.rows).toHaveLength(5);
    expect(activeRows.rows.every((row) => row.n === 1)).toBe(true);
    const bookingCount = await pool.query('select count(*)::int as c from bookings');
    expect(bookingCount.rows[0].c).toBe(1);
  });

  it('has the database-level exclusion constraint and frees resources on cancellation', async () => {
    const booking = await createOnlineBooking(bookingPayload({ players: 1 }));
    const resourceId = booking.resources[0].id;
    const start = new Date(booking.starts_at);
    const end = new Date(booking.ends_at);

    // Direct conflicting insert must be rejected by the GiST exclusion constraint.
    const client = await pool.connect();
    try {
      await client.query('begin');
      const dummy = await client.query(
        `insert into bookings (zone_id, duration_id, customer_name, players, unit_count, starts_at, ends_at, status, source, subtotal_paise, total_paise, expires_at)
         values ($1,$2,'Dummy',1,1,$3,$4,'pending','online',10000,10000, now() + interval '1 day') returning id`,
        [ZONE.pc, DURATION.pc60, start.toISOString(), end.toISOString()],
      );
      await client.query(
        `insert into booking_resources (booking_id, resource_id, time_range, is_active) values ($1,$2,tstzrange($3,$4,'[)'),true)`,
        [dummy.rows[0].id, resourceId, start.toISOString(), end.toISOString()],
      );
      throw new Error('__CONSTRAINT_NOT_ENFORCED__');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message === '__CONSTRAINT_NOT_ENFORCED__' ? '' : message).toContain('booking_resources_no_overlap');
    } finally {
      await client.query('rollback').catch(() => undefined);
      client.release();
    }

    await runAs('authenticated', STAFF_ID, async (client) => {
      await client.query('select admin_update_booking_status($1, $2, $3)', [booking.id, 'cancelled', 'Test cancel']);
    });
    const rows = await pool.query(
      'select is_active from booking_resources where booking_id = $1',
      [booking.id],
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows.every((row) => row.is_active === false)).toBe(true);

    // The freed slot is bookable again.
    const rebook = await createOnlineBooking(bookingPayload({ players: 1, phone: '9123456780' }));
    expect(rebook.status).toBe('pending');
  });

  it('expires pending holds and releases resources back to availability', async () => {
    const booking = await createOnlineBooking(bookingPayload({ players: 5 }));
    await pool.query("update bookings set expires_at = now() - interval '1 minute' where id = $1", [booking.id]);
    const expired = await runAs('service_role', null, async (client) => {
      const result = await client.query('select expire_pending_bookings() as n');
      return result.rows[0].n;
    });
    expect(expired).toBe(1);
    const state = await pool.query('select status from bookings where id = $1', [booking.id]);
    expect(state.rows[0].status).toBe('expired');
    const active = await pool.query('select count(*)::int as c from booking_resources where booking_id = $1 and is_active', [
      booking.id,
    ]);
    expect(active.rows[0].c).toBe(0);
    const history = await pool.query(
      "select to_status, reason from booking_status_history where booking_id = $1 order by id",
      [booking.id],
    );
    expect(history.rows.map((r) => r.to_status)).toEqual(['pending', 'expired']);
    expect(history.rows[1].reason).toBe('Pending hold expired');

    const rebook = await createOnlineBooking(bookingPayload({ players: 5, phone: '9123456780' }));
    expect(rebook.status).toBe('pending');
  });
});

describe('status transitions, history and rescheduling', () => {
  it('enforces the state machine and records history/timestamps', async () => {
    const booking = await createOnlineBooking(bookingPayload());
    await runAs('authenticated', STAFF_ID, async (client) => {
      const pending = (
        await client.query("select admin_update_booking_status($1, 'pending', null) as b", [booking.id]).catch((err) => {
          throw err;
        })
      ).rows[0].b;
      void pending;
    }).catch((error) => {
      expect(String(error.message)).toContain('INVALID_TRANSITION');
    });

    const confirmed = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'confirmed',
        'Confirmed by staff',
      ]);
      return result.rows[0].b;
    });
    expect(confirmed.status).toBe('confirmed');

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'pending', null]),
      ),
      'INVALID_TRANSITION',
    );

    const checkedIn = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'checked_in',
        'Arrived',
      ]);
      return result.rows[0].b;
    });
    expect(checkedIn.status).toBe('checked_in');
    expect(checkedIn.checked_in_at).toBeTruthy();

    const completed = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'completed',
        'Session done',
      ]);
      return result.rows[0].b;
    });
    expect(completed.status).toBe('completed');
    expect(completed.completed_at).toBeTruthy();

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'cancelled', null]),
      ),
      'INVALID_TRANSITION',
    );

    const history = await pool.query(
      'select from_status, to_status, reason from booking_status_history where booking_id = $1 order by id',
      [booking.id],
    );
    expect(history.rows).toEqual([
      { from_status: null, to_status: 'pending', reason: 'Booked online' },
      { from_status: 'pending', to_status: 'confirmed', reason: 'Confirmed by staff' },
      { from_status: 'confirmed', to_status: 'checked_in', reason: 'Arrived' },
      { from_status: 'checked_in', to_status: 'completed', reason: 'Session done' },
    ]);
  });

  it('creates walk-in bookings with optional payment and allows unaligned start times', async () => {
    const walkIn = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_create_booking($1::jsonb) as b', [
        JSON.stringify({
          zone_id: ZONE.pc,
          duration_id: DURATION.pc60,
          players: 2,
          starts_at: futureSlot(4, '20:10'),
          name: 'Walk In',
          phone: '9123456780',
          source: 'walk_in',
          payment_method: 'cash',
          payment_amount_paise: 20000,
          payment_collect_method: 'cash',
          payment_reference: 'CASH-1',
          idempotency_key: 'walkin-1',
        }),
      ]);
      return result.rows[0].b;
    });
    expect(walkIn.status).toBe('confirmed');
    expect(walkIn.source).toBe('walk_in');
    expect(walkIn.total_paise).toBe(20000);
    expect(walkIn.amount_paid_paise).toBe(20000);
    expect(walkIn.payment_status).toBe('paid');
    expect(walkIn.balance_paise).toBe(0);
    expect(walkIn.payments).toHaveLength(1);

    const unpaidWalkIn = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_create_booking($1::jsonb) as b', [
        JSON.stringify({
          zone_id: ZONE.console,
          duration_id: DURATION.console60,
          players: 2,
          starts_at: futureSlot(4, '20:00'),
          name: 'Unpaid Walk In',
          phone: '9234567890',
          source: 'walk_in',
          payment_method: 'pay_at_venue',
        }),
      ]);
      return result.rows[0].b;
    });
    expect(unpaidWalkIn.status).toBe('confirmed');
    expect(unpaidWalkIn.payment_status).toBe('unpaid');
    expect(unpaidWalkIn.balance_paise).toBe(30000);
  });

  it('reschedules bookings atomically, recalculates pricing and rejects pending payments', async () => {
    const booking = await createOnlineBooking(bookingPayload({ players: 2, payment_method: 'upi' }));
    await runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [booking.reference, '9876543210', 'UTR123456']),
    );
    const newStart = futureSlot(2, '22:00');

    const rescheduled = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_reschedule_booking($1,$2::jsonb) as b', [
        booking.id,
        JSON.stringify({ starts_at: newStart, players: 3 }),
      ]);
      return result.rows[0].b;
    });
    expect(new Date(rescheduled.starts_at).toISOString()).toBe(newStart);
    expect(rescheduled.players).toBe(3);
    expect(rescheduled.total_paise).toBe(30000);
    expect(rescheduled.payment_status).toBe('unpaid');
    expect(rescheduled.resources).toHaveLength(3);

    const payments = await pool.query('select status, notes from payments where booking_id = $1', [booking.id]);
    expect(payments.rows).toEqual([
      expect.objectContaining({ status: 'rejected', notes: expect.stringContaining('rescheduled') }),
    ]);
    const activeResources = await pool.query(
      'select count(*)::int as c from booking_resources where booking_id = $1 and is_active',
      [booking.id],
    );
    expect(activeResources.rows[0].c).toBe(3);
  });

  it('keeps the old allocation when a reschedule target is full', async () => {
    const bookingA = await createOnlineBooking(bookingPayload({ players: 1, idempotency_key: 'resched-a' }));
    const bookingB = await createOnlineBooking(
      bookingPayload({ players: 5, phone: '9123456780', starts_at: futureSlot(2, '22:00'), idempotency_key: 'resched-b' }),
    );
    expect(bookingB.resources).toHaveLength(5);

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_reschedule_booking($1,$2::jsonb)', [
          bookingA.id,
          JSON.stringify({ starts_at: futureSlot(2, '22:00') }),
        ]),
      ),
      'SLOT_UNAVAILABLE',
    );

    const bookingRow = await pool.query('select starts_at from bookings where id = $1', [bookingA.id]);
    expect(new Date(bookingRow.rows[0].starts_at).toISOString()).toBe(new Date(bookingA.starts_at).toISOString());
    const active = await pool.query(
      'select count(*)::int as c from booking_resources where booking_id = $1 and is_active',
      [bookingA.id],
    );
    expect(active.rows[0].c).toBe(1);
  });
});

describe('memberships', () => {
  it('activates a plan, records payment and deducts minutes once at check-in', async () => {
    const membership = await activateMembership(PLAN.pro);
    expect(membership).toMatchObject({
      status: 'active',
      balance_minutes: 3000,
      purchased_minutes: 3000,
      plan: expect.objectContaining({ name: 'Pro', price_paise: 200000 }),
    });
    expect(membership.member_code).toMatch(/^NGH-[A-Z0-9]{6}$/);

    const payment = await pool.query('select amount_paise, method, status from payments where membership_id = $1', [
      membership.id,
    ]);
    expect(payment.rows).toEqual([{ amount_paise: 200000, method: 'cash', status: 'verified' }]);
    const tx = await pool.query('select type, minutes_delta, balance_after from membership_transactions where membership_id = $1', [
      membership.id,
    ]);
    expect(tx.rows).toEqual([{ type: 'activation', minutes_delta: 3000, balance_after: 3000 }]);

    const booking = await createOnlineBooking(
      bookingPayload({
        membership_code: membership.member_code,
        payment_method: 'pay_at_venue',
        idempotency_key: 'member-booking-1',
      }),
    );
    expect(booking.payment_method).toBe('membership');
    expect(booking.membership_id).toBe(membership.id);
    expect(booking.membership_minutes).toBe(60);
    expect(booking.membership_deducted).toBe(false);
    expect(booking.balance_paise).toBe(0);
    expect(booking.total_paise).toBeGreaterThan(0);

    // Not deducted at booking time.
    let balance = await pool.query('select balance_minutes, status from memberships where id = $1', [membership.id]);
    expect(balance.rows[0]).toEqual({ balance_minutes: 3000, status: 'active' });

    await runAs('authenticated', STAFF_ID, async (client) => {
      await client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'confirmed', null]);
      await client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'checked_in', null]);
    });
    balance = await pool.query('select balance_minutes, status from memberships where id = $1', [membership.id]);
    expect(balance.rows[0]).toEqual({ balance_minutes: 2940, status: 'active' });
    const deducted = await pool.query('select type, minutes_delta, balance_after, booking_id from membership_transactions where membership_id = $1 and type = $2', [
      membership.id,
      'deduction',
    ]);
    expect(deducted.rows).toEqual([{ type: 'deduction', minutes_delta: -60, balance_after: 2940, booking_id: booking.id }]);

    const checkedIn = await pool.query('select membership_deducted, payment_status from bookings where id = $1', [booking.id]);
    expect(checkedIn.rows[0]).toEqual({ membership_deducted: true, payment_status: 'paid' });

    // Completing does not deduct a second time.
    const completed = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'completed',
        null,
      ]);
      return result.rows[0].b;
    });
    expect(completed.membership_deducted).toBe(true);
    balance = await pool.query('select balance_minutes from memberships where id = $1', [membership.id]);
    expect(balance.rows[0].balance_minutes).toBe(2940);
  });

  it('deducts directly on confirmed -> completed and never deducts on cancellation', async () => {
    const membership = await activateMembership(PLAN.starter);
    const booking = await createOnlineBooking(
      bookingPayload({ membership_code: membership.member_code, idempotency_key: 'direct-complete' }),
    );
    const completed = await runAs('authenticated', STAFF_ID, async (client) => {
      await client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'confirmed', null]);
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'completed',
        'Paid with hours',
      ]);
      return result.rows[0].b;
    });
    expect(completed.status).toBe('completed');
    expect(completed.membership_deducted).toBe(true);
    const balance = await pool.query('select balance_minutes from memberships where id = $1', [membership.id]);
    expect(balance.rows[0].balance_minutes).toBe(1200 - 60);

    const cancelledBooking = await createOnlineBooking(
      bookingPayload({ membership_code: membership.member_code, idempotency_key: 'member-cancel' }),
    );
    await runAs('authenticated', STAFF_ID, async (client) => {
      await client.query('select admin_update_booking_status($1,$2,$3)', [cancelledBooking.id, 'cancelled', 'Changed plans']);
    });
    const afterCancel = await pool.query('select balance_minutes from memberships where id = $1', [membership.id]);
    expect(afterCancel.rows[0].balance_minutes).toBe(1140);
  });

  it('validates member code, phone, balance and supports adjustments', async () => {
    const membership = await activateMembership(PLAN.starter);

    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: membership.member_code, phone: '9123456780' })),
      'MEMBERSHIP_INVALID',
    );
    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: 'NGH-NOPE00' })),
      'MEMBERSHIP_INVALID',
    );

    const adjusted = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_adjust_membership($1,$2,$3) as m', [
        membership.id,
        -1170,
        'Correction to 30 minutes',
      ]);
      return result.rows[0].m;
    });
    expect(adjusted.balance_minutes).toBe(30);
    expect(adjusted.status).toBe('active');

    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: membership.member_code, idempotency_key: 'insufficient' })),
      'MEMBERSHIP_INSUFFICIENT_BALANCE',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_adjust_membership($1,$2,$3)', [membership.id, -31, 'Too much']),
      ),
      'INVALID_BALANCE',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_adjust_membership($1,$2,$3)', [membership.id, 10, null]),
      ),
      'INVALID_INPUT',
    );

    const exhausted = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_adjust_membership($1,$2,$3) as m', [
        membership.id,
        -30,
        'Used up',
      ]);
      return result.rows[0].m;
    });
    expect(exhausted).toMatchObject({ balance_minutes: 0, status: 'exhausted' });
    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: membership.member_code, idempotency_key: 'exhausted' })),
      'MEMBERSHIP_INSUFFICIENT_BALANCE',
    );
  });

  it('handles membership expiry, renewal and cancellation', async () => {
    const membership = await activateMembership(PLAN.pro);
    await pool.query("update memberships set expires_at = now() - interval '1 day' where id = $1", [membership.id]);

    // Lazy expiry blocks new bookings even before maintenance runs.
    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: membership.member_code, idempotency_key: 'expired-code' })),
      'MEMBERSHIP_EXPIRED',
    );

    const maintenance = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_run_maintenance() as r');
      return result.rows[0].r;
    });
    expect(maintenance).toHaveProperty('expired_bookings');
    expect(maintenance).toHaveProperty('expired_memberships');
    expect(maintenance.expired_memberships).toBe(1);

    const expiredState = await pool.query('select status from memberships where id = $1', [membership.id]);
    expect(expiredState.rows[0].status).toBe('expired');

    const renewal = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_renew_membership($1,$2,$3,$4) as m', [
        membership.id,
        'upi',
        'UTR-RENEW-1',
        'Renewal',
      ]);
      return result.rows[0].m;
    });
    expect(renewal.status).toBe('active');
    expect(renewal.balance_minutes).toBe(6000);
    expect(renewal.purchased_minutes).toBe(6000);
    const renewalTx = await pool.query(
      "select type, minutes_delta, balance_after from membership_transactions where membership_id = $1 and type = 'renewal'",
      [membership.id],
    );
    expect(renewalTx.rows).toEqual([{ type: 'renewal', minutes_delta: 3000, balance_after: 6000 }]);
    const renewalPayment = await pool.query(
      "select amount_paise, method, reference, status from payments where membership_id = $1 and reference = 'UTR-RENEW-1'",
      [membership.id],
    );
    expect(renewalPayment.rows).toEqual([{ amount_paise: 200000, method: 'upi', reference: 'UTR-RENEW-1', status: 'verified' }]);

    const cancelled = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query("select admin_update_membership_status($1,'cancelled') as m", [membership.id]);
      return result.rows[0].m;
    });
    expect(cancelled.status).toBe('cancelled');
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_renew_membership($1,$2,$3,$4)', [membership.id, 'cash', null, null]),
      ),
      'INVALID_STATE',
    );
    await expectDbError(
      createOnlineBooking(bookingPayload({ membership_code: membership.member_code, idempotency_key: 'cancelled-member' })),
      'MEMBERSHIP_INVALID',
    );
  });

  it('logs expiry transactions via expire_memberships and rejects check-in after expiry', async () => {
    const membership = await activateMembership(PLAN.starter);
    const booking = await createOnlineBooking(
      bookingPayload({ membership_code: membership.member_code, idempotency_key: 'expire-before-checkin' }),
    );
    await runAs('authenticated', STAFF_ID, (client) =>
      client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'confirmed', null]),
    );
    await pool.query("update memberships set expires_at = now() - interval '1 hour' where id = $1", [membership.id]);
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_update_booking_status($1,$2,$3)', [booking.id, 'checked_in', null]),
      ),
      'MEMBERSHIP_EXPIRED',
    );
    const maintenance = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_run_maintenance() as r');
      return result.rows[0].r;
    });
    expect(maintenance.expired_memberships).toBeGreaterThanOrEqual(1);
    const expiryTx = await pool.query(
      "select type, minutes_delta, balance_after from membership_transactions where membership_id = $1 and type = 'expiry'",
      [membership.id],
    );
    expect(expiryTx.rows).toEqual([{ type: 'expiry', minutes_delta: 0, balance_after: 1200 }]);
  });

  it('unlinks membership coverage before check-in', async () => {
    const membership = await activateMembership(PLAN.starter);
    const booking = await createOnlineBooking(
      bookingPayload({ membership_code: membership.member_code, idempotency_key: 'unlink' }),
    );
    expect(booking.payment_method).toBe('membership');
    const unlinked = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_unlink_membership($1) as b', [booking.id]);
      return result.rows[0].b;
    });
    expect(unlinked.membership_id).toBeNull();
    expect(unlinked.membership_minutes).toBe(0);
    expect(unlinked.payment_method).toBe('pay_at_venue');
    expect(unlinked.payment_status).toBe('unpaid');
    expect(unlinked.balance_paise).toBe(unlinked.total_paise);

    const noop = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_unlink_membership($1) as b', [booking.id]);
      return result.rows[0].b;
    });
    expect(noop.payment_method).toBe('pay_at_venue');
  });
});

describe('payments (manual UPI verification and recording)', () => {
  it('extends a submitted UTR hold without confirming or crediting it, bounded by session start', async () => {
    const booking = await createOnlineBooking(bookingPayload({ payment_method: 'upi' }));
    const initial = new Date(booking.expires_at).getTime();
    const submitted = await runAs('service_role', null, async (client) => (
      await client.query('select submit_upi_payment_reference($1,$2,$3) as b', [
        booking.reference, '9876543210', 'UTR-HOLD-001',
      ])
    ).rows[0].b);
    expect(submitted.status).toBe('pending');
    expect(submitted.payment_status).toBe('pending_verification');
    expect(submitted.amount_paid_paise).toBe(0);
    expect(new Date(submitted.expires_at).getTime()).toBeGreaterThan(initial);
    expect(new Date(submitted.expires_at).getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000);
    expect(new Date(submitted.expires_at).getTime()).toBeLessThanOrEqual(new Date(booking.starts_at).getTime());

    const closeBooking = await createOnlineBooking(bookingPayload({
      payment_method: 'upi', zone_id: ZONE.sim, duration_id: DURATION.sim20,
      starts_at: futureSlot(1), idempotency_key: 'nearby-upi',
    }));
    const capped = await runAs('service_role', null, async (client) => (
      await client.query('select submit_upi_payment_reference($1,$2,$3) as b', [
        closeBooking.reference, '9876543210', 'UTR-HOLD-002',
      ])
    ).rows[0].b);
    expect(new Date(capped.expires_at).getTime()).toBeLessThanOrEqual(new Date(closeBooking.starts_at).getTime());
  });

  it('rejects duplicate UTRs across bookings and rejects submissions after the hold expires', async () => {
    const first = await createOnlineBooking(bookingPayload({ payment_method: 'upi' }));
    const second = await createOnlineBooking(bookingPayload({
      payment_method: 'upi', phone: '9123456780', starts_at: futureSlot(3),
    }));
    await runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [first.reference, '9876543210', 'UTR-UNIQUE-001']),
    );
    await expectDbError(runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [second.reference, '9123456780', 'utr-unique-001']),
    ), 'payments_live_upi_reference_idx');
    await pool.query("update bookings set expires_at = now() - interval '1 second' where id = $1", [second.id]);
    await expectDbError(runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [second.reference, '9123456780', 'UTR-NEW-002']),
    ), 'BOOKING_HOLD_EXPIRED');
  });

  it('confirms a fully paid pending booking on staff verification, and frees a rejected UTR hold', async () => {
    const paid = await createOnlineBooking(bookingPayload({ payment_method: 'upi' }));
    await runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [paid.reference, '9876543210', 'UTR-CONFIRM-001']),
    );
    const payment = (await pool.query('select id from payments where booking_id = $1', [paid.id])).rows[0].id;
    await runAs('authenticated', STAFF_ID, (client) =>
      client.query("select admin_review_payment($1,'verify','Matched amount and UTR in bank app')", [payment]),
    );
    const confirmed = (await pool.query('select status, payment_status, expires_at from bookings where id = $1', [paid.id])).rows[0];
    expect(confirmed).toMatchObject({ status: 'confirmed', payment_status: 'paid' });
    const history = await pool.query('select to_status, reason from booking_status_history where booking_id = $1 order by id', [paid.id]);
    expect(history.rows.at(-1)).toEqual({ to_status: 'confirmed', reason: 'UPI payment verified by staff' });
    const confirmedResources = await pool.query('select count(*)::int as c from booking_resources where booking_id = $1 and is_active', [paid.id]);
    expect(confirmedResources.rows[0].c).toBe(1);

    const rejected = await createOnlineBooking(bookingPayload({
      payment_method: 'upi', starts_at: futureSlot(4), idempotency_key: 'upi-reject',
    }));
    await runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [rejected.reference, '9876543210', 'UTR-REJECT-001']),
    );
    const rejectId = (await pool.query('select id from payments where booking_id = $1', [rejected.id])).rows[0].id;
    await runAs('authenticated', STAFF_ID, (client) =>
      client.query("select admin_review_payment($1,'reject','No matching credit')", [rejectId]),
    );
    const released = (await pool.query('select status, payment_status from bookings where id = $1', [rejected.id])).rows[0];
    expect(released).toEqual({ status: 'expired', payment_status: 'unpaid' });
    const resources = await pool.query('select count(*)::int as c from booking_resources where booking_id = $1 and is_active', [rejected.id]);
    expect(resources.rows[0].c).toBe(0);
  });

  it('does not confirm an expired UPI booking when staff reconcile a late payment', async () => {
    const booking = await createOnlineBooking(bookingPayload({ payment_method: 'upi' }));
    await runAs('service_role', null, (client) =>
      client.query('select submit_upi_payment_reference($1,$2,$3)', [booking.reference, '9876543210', 'UTR-LATE-001']),
    );
    await pool.query("update bookings set expires_at = now() - interval '1 second' where id = $1", [booking.id]);
    await runAs('service_role', null, (client) => client.query('select expire_pending_bookings()', []));
    const payment = (await pool.query('select id from payments where booking_id = $1', [booking.id])).rows[0].id;
    await runAs('authenticated', STAFF_ID, (client) =>
      client.query("select admin_review_payment($1,'verify','Credit received after hold expired')", [payment]),
    );
    const state = (await pool.query('select status, payment_status from bookings where id = $1', [booking.id])).rows[0];
    expect(state).toEqual({ status: 'expired', payment_status: 'paid' });
  });

  it('keeps UPI unpaid until staff verify, then supports refund and partial payments', async () => {
    const booking = await createOnlineBooking(bookingPayload({ payment_method: 'upi', idempotency_key: 'upi-flow' }));
    expect(booking.payment_status).toBe('unpaid');
    expect(booking.balance_paise).toBe(10000);

    const submitted = await runAs('service_role', null, async (client) => {
      const result = await client.query('select submit_upi_payment_reference($1,$2,$3) as b', [
        booking.reference,
        '9876543210',
        'UTR-AXIS-001',
      ]);
      return result.rows[0].b;
    });
    expect(submitted.payment_status).toBe('pending_verification');
    expect(submitted.amount_paid_paise).toBe(0);
    expect(submitted.balance_paise).toBe(10000);

    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_upi_payment_reference($1,$2,$3)', [booking.reference, '9876543210', 'UTR-AXIS-002']),
      ),
      'PAYMENT_ALREADY_SUBMITTED',
    );
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_upi_payment_reference($1,$2,$3)', [booking.reference, '9123456780', 'UTR-AXIS-003']),
      ),
      'BOOKING_NOT_FOUND',
    );
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_upi_payment_reference($1,$2,$3)', [booking.reference, '9876543210', 'ab']),
      ),
      'INVALID_PAYMENT',
    );

    const paymentId = (await pool.query('select id from payments where booking_id = $1', [booking.id])).rows[0].id;
    const verified = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query("select admin_review_payment($1,'verify','Matched in bank statement') as p", [
        paymentId,
      ]);
      return result.rows[0].p;
    });
    expect(verified.status).toBe('verified');
    let state = (await pool.query('select payment_status, amount_paid_paise from bookings where id = $1', [booking.id])).rows[0];
    expect(state).toEqual({ payment_status: 'paid', amount_paid_paise: 10000 });

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query("select admin_review_payment($1,'verify',null)", [paymentId]),
      ),
      'INVALID_PAYMENT',
    );

    const refunded = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query("select admin_review_payment($1,'refund','Customer cancelled') as p", [
        paymentId,
      ]);
      return result.rows[0].p;
    });
    expect(refunded.status).toBe('refunded');
    state = (await pool.query('select payment_status, amount_paid_paise from bookings where id = $1', [booking.id])).rows[0];
    expect(state).toEqual({ payment_status: 'refunded', amount_paid_paise: 0 });

    const partial = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_record_payment($1,$2,$3,$4,$5) as b', [
        booking.id,
        6000,
        'cash',
        null,
        'Part payment at desk',
      ]);
      return result.rows[0].b;
    });
    expect(partial.payment_status).toBe('partial');
    expect(partial.amount_paid_paise).toBe(6000);
    expect(partial.balance_paise).toBe(4000);

    const paid = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_record_payment($1,$2,$3,$4,$5) as b', [
        booking.id,
        4000,
        'card',
        'CARD-XX',
        'Balance',
      ]);
      return result.rows[0].b;
    });
    expect(paid.payment_status).toBe('paid');
    expect(paid.amount_paid_paise).toBe(10000);
    expect(paid.balance_paise).toBe(0);

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_record_payment($1,$2,$3,$4,$5)', [booking.id, 0, 'cash', null, null]),
      ),
      'INVALID_PAYMENT',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_record_payment($1,$2,$3,$4,$5)', [booking.id, 100, 'bitcoin', null, null]),
      ),
      'INVALID_PAYMENT',
    );
  });

  it('auto-rejects pending UPI payments when a booking is cancelled and blocks payments on cancelled bookings', async () => {
    const booking = await createOnlineBooking(
      bookingPayload({ payment_method: 'upi', upi_reference: 'UTR-PENDING-9', idempotency_key: 'cancel-pending' }),
    );
    expect(booking.payment_status).toBe('pending_verification');
    const cancelled = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_booking_status($1,$2,$3) as b', [
        booking.id,
        'cancelled',
        null,
      ]);
      return result.rows[0].b;
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelled_reason).toBe('Cancelled by staff');
    expect(cancelled.payment_status).toBe('unpaid');
    const payment = await pool.query('select status, notes from payments where booking_id = $1', [booking.id]);
    expect(payment.rows[0].status).toBe('rejected');
    expect(payment.rows[0].notes).toContain('booking cancelled');

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_record_payment($1,$2,$3,$4,$5)', [booking.id, 1000, 'cash', null, null]),
      ),
      'INVALID_PAYMENT',
    );
  });
});

describe('permissions and row-level security', () => {
  it('does not grant staff access when a new Auth user is created', async () => {
    const id = crypto.randomUUID();
    await expectDbError(runAs('postgres', id, async (client) => {
      await client.query("insert into auth.users (id, email) values ($1, 'new-user@test.local')", [id]);
      await client.query('set local role authenticated');
      const profile = await client.query('select role, is_active from profiles where id = $1', [id]);
      expect(profile.rows).toEqual([{ role: 'staff', is_active: false }]);
      await client.query('select admin_reception_snapshot()');
    }, { commit: false }), 'FORBIDDEN');
  });

  it('publishes untitled video-only Showcase items with owner-only writes', async () => {
    const path = 'showcase/test.webm';
    const url = `https://example.com/${path}`;

    await expectDbError(runAs('authenticated', STAFF_ID, (client) =>
      client.query("insert into gallery_items (title, video_url) values ('Walkthrough', $1)", [url]),
    ), 'row-level security');
    await expectDbError(runAs('authenticated', STAFF_ID, (client) =>
      client.query("insert into storage.objects (bucket_id, name) values ('gallery', $1)", [path]),
    ), 'row-level security');
    await expectDbError(runAs('authenticated', OWNER_ID, (client) =>
      client.query("insert into gallery_items (title) values ('Missing media')"),
    ), 'gallery_item_has_media');

    await runAs('authenticated', OWNER_ID, async (client) => {
      await client.query("insert into storage.objects (bucket_id, name) values ('gallery', $1)", [path]);
      await client.query(
        'insert into gallery_items (video_url, storage_path) values ($1, $2)', [url, path],
      );
    });

    const publicItems = await runAs('anon', null, (client) =>
      client.query('select title, image_url, video_url from gallery_items'),
    );
    expect(publicItems.rows).toEqual([{ title: null, image_url: null, video_url: url }]);

    const staffDelete = await runAs('authenticated', STAFF_ID, (client) =>
      client.query('delete from gallery_items where storage_path = $1', [path]),
    );
    expect(staffDelete.rowCount).toBe(0);

    await runAs('authenticated', OWNER_ID, async (client) => {
      expect((await client.query('delete from gallery_items where storage_path = $1', [path])).rowCount).toBe(1);
      expect((await client.query("delete from storage.objects where bucket_id = 'gallery' and name = $1", [path])).rowCount).toBe(1);
    });
  });

  it('restricts anonymous and non-admin reads to public active/published data', async () => {
    await insertCustomer();
    const booking = await createOnlineBooking(bookingPayload());
    await runAs('authenticated', STAFF_ID, async (client) => {
      await client.query('select admin_record_payment($1,$2,$3,$4,$5)', [booking.id, 10000, 'cash', null, null]);
    });
    await pool.query(
      `insert into contact_messages (name, phone, message) values ('Asha', '9876543210', 'Hello')`,
    );
    await pool.query(
      `insert into events (slug, title, starts_at, status) values
        ('published-event', 'Published Event', now() + interval '2 days', 'published'),
        ('draft-event', 'Draft Event', now() + interval '2 days', 'draft')`,
    );
    await pool.query(
      `insert into gallery_items (title, image_url, is_published) values
        ('Public photo', 'https://example.com/a.jpg', true),
        ('Hidden photo', 'https://example.com/b.jpg', false)`,
    );

    const publicCounts = await runAs('anon', null, async (client) => {
      const tables = [
        'zones',
        'zone_durations',
        'resources',
        'plans',
        'promotions',
        'opening_hours',
        'settings',
        'site_content',
        'events',
        'gallery_items',
        'customers',
        'memberships',
        'bookings',
        'booking_resources',
        'booking_status_history',
        'payments',
        'membership_transactions',
        'profiles',
        'audit_logs',
        'contact_messages',
        'event_registrations',
        'membership_enquiries',
        'closures',
        'rate_limits',
      ];
      const counts: Record<string, number> = {};
      for (const table of tables) {
        const result = await client.query(`select count(*)::int as c from ${table}`);
        counts[table] = result.rows[0].c;
      }
      return counts;
    });
    expect(publicCounts.zones).toBe(3);
    expect(publicCounts.plans).toBe(3);
    expect(publicCounts.promotions).toBe(3);
    expect(publicCounts.events).toBe(1);
    expect(publicCounts.gallery_items).toBe(1);
    expect(publicCounts.opening_hours).toBe(7);
    expect(publicCounts.settings).toBeGreaterThan(0);
    expect(publicCounts.site_content).toBeGreaterThan(0);
    for (const hidden of [
      'customers',
      'memberships',
      'bookings',
      'booking_resources',
      'booking_status_history',
      'payments',
      'membership_transactions',
      'profiles',
      'audit_logs',
      'contact_messages',
      'event_registrations',
      'membership_enquiries',
      'closures',
      'rate_limits',
    ]) {
      expect(publicCounts[hidden]).toBe(0);
    }

    const eventTitles = await runAs('anon', null, async (client) => {
      const result = await client.query('select title from events');
      return result.rows.map((r) => r.title);
    });
    expect(eventTitles).toEqual(['Published Event']);

    const plainCounts = await runAs('authenticated', PLAIN_ID, async (client) => {
      const result = await client.query(
        'select (select count(*)::int from bookings) as bookings, (select count(*)::int from customers) as customers, (select count(*)::int from profiles) as profiles, (select count(*)::int from zones) as zones',
      );
      return result.rows[0];
    });
    expect(plainCounts).toEqual({ bookings: 0, customers: 0, profiles: 1, zones: 3 });
  });

  it('enforces owner-only configuration writes while staff manage operations', async () => {
    const messageId = (
      await pool.query(`insert into contact_messages (name, phone, message) values ('Asha', '9876543210', 'Hello') returning id`)
    ).rows[0].id;

    // Staff reads operational tables but not audit logs or other profiles.
    const staffReads = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query(
        `select
           (select count(*)::int from contact_messages) as messages,
           (select count(*)::int from profiles) as profiles,
           (select count(*)::int from audit_logs) as audit_logs`,
      );
      const msg = await client.query("update contact_messages set status = 'read' where id = $1 returning status", [
        messageId,
      ]);
      return { ...result.rows[0], updatedStatus: msg.rows[0]?.status };
    });
    expect(staffReads).toMatchObject({ messages: 1, profiles: 1, audit_logs: 0, updatedStatus: 'read' });

    // Staff cannot update settings (RLS filters the row) or insert zones (RLS denies).
    const staffSettingUpdate = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query(
        "update settings set value = '\"Hacked\"'::jsonb where key = 'business_name' returning key",
      );
      return result.rowCount;
    });
    expect(staffSettingUpdate).toBe(0);
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query("insert into zones (slug, name) values ('staff-zone', 'Staff Zone')"),
      ),
      'row-level security',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query("insert into site_content (key, value) values ('staff-key', '\"x\"'::jsonb)"),
      ),
      'row-level security',
    );
    const staffOtherProfileUpdate = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query("update profiles set full_name = 'Hacked' where id = $1", [OWNER_ID]);
      const ownProfileUpdate = await client.query("update profiles set full_name = 'Self Edit' where id = $1", [STAFF_ID]);
      return (result.rowCount ?? 0) + (ownProfileUpdate.rowCount ?? 0);
    });
    expect(staffOtherProfileUpdate).toBe(0);

    // Owner can manage config, trigger audit logs, and read all profiles + audit logs.
    await runAs(
      'authenticated',
      OWNER_ID,
      async (client) => {
        await client.query("insert into zones (slug, name) values ('owner-zone', 'Owner Zone')");
        const updated = await client.query(
          "update settings set value = '\"Owner Hub\"'::jsonb where key = 'business_name' returning value",
        );
        expect(updated.rows[0].value).toBe('Owner Hub');
        const audit = await client.query(
          "select action, entity_type, actor_email from audit_logs where entity_type = 'zones' order by id desc limit 1",
        );
        expect(audit.rows[0]).toMatchObject({
          action: 'insert',
          entity_type: 'zones',
          actor_email: 'owner@test.local',
        });
        const profiles = await client.query('select count(*)::int as c from profiles');
        expect(profiles.rows[0].c).toBe(3);
        const logs = await client.query("select count(*)::int as c from audit_logs where entity_type = 'settings'");
        expect(logs.rows[0].c).toBeGreaterThan(0);
      },
      { commit: false },
    );
  });

  it('enforces RPC execution grants and admin/owner authorization inside functions', async () => {
    // Anonymous cannot execute any sensitive RPCs.
    await expectDbError(
      runAs('anon', null, (client) => client.query('select admin_run_maintenance()')),
      'permission denied',
    );
    await expectDbError(
      runAs('anon', null, (client) =>
        client.query(
          'select create_online_booking($1::jsonb)',
          [JSON.stringify(bookingPayload())],
        ),
      ),
      'permission denied',
    );
    await expectDbError(
      runAs('anon', null, (client) => client.query('select public_get_availability($1,$2,60,1)', [ZONE.pc, istDateKey(2)])),
      'permission denied',
    );

    // Authenticated non-admin cannot execute service-only public functions, and admin RPCs reject them.
    await expectDbError(
      runAs('authenticated', PLAIN_ID, (client) =>
        client.query('select create_online_booking($1::jsonb)', [JSON.stringify(bookingPayload())]),
      ),
      'permission denied',
    );
    await expectDbError(
      runAs('authenticated', PLAIN_ID, (client) => client.query('select admin_run_maintenance()')),
      'FORBIDDEN',
    );
    await expectDbError(
      runAs('authenticated', PLAIN_ID, (client) =>
        client.query('select admin_create_booking($1::jsonb)', [
          JSON.stringify({
            zone_id: ZONE.pc,
            duration_id: DURATION.pc60,
            players: 1,
            starts_at: futureSlot(),
            source: 'walk_in',
          }),
        ]),
      ),
      'FORBIDDEN',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select create_online_booking($1::jsonb)', [JSON.stringify(bookingPayload())]),
      ),
      'permission denied',
    );

    // Staff and owners can use admin RPCs.
    const staffMaintenance = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_run_maintenance() as r');
      return result.rows[0].r;
    });
    expect(staffMaintenance).toEqual({ expired_bookings: 0, expired_memberships: 0 });
    const ownerMaintenance = await runAs('authenticated', OWNER_ID, async (client) => {
      const result = await client.query('select admin_run_maintenance() as r');
      return result.rows[0].r;
    });
    expect(ownerMaintenance).toEqual({ expired_bookings: 0, expired_memberships: 0 });
  });

  it('allows staff to update event registrations and messages but not owner-managed events', async () => {
    const eventId = (
      await pool.query(
        `insert into events (slug, title, starts_at, status, capacity) values ('test-cup', 'Test Cup', now() + interval '2 days', 'published', 10) returning id`,
      )
    ).rows[0].id;
    const regId = (
      await pool.query(
        `insert into event_registrations (event_id, name, phone) values ($1, 'Asha', '9876543210') returning id`,
        [eventId],
      )
    ).rows[0].id;

    const staffResult = await runAs('authenticated', STAFF_ID, async (client) => {
      const reg = await client.query(
        "update event_registrations set status = 'confirmed' where id = $1 returning status",
        [regId],
      );
      const eventUpdate = await client.query(
        "update events set title = 'Hacked' where id = $1 returning title",
        [eventId],
      );
      return { regStatus: reg.rows[0]?.status, eventRowsUpdated: eventUpdate.rowCount };
    });
    expect(staffResult).toEqual({ regStatus: 'confirmed', eventRowsUpdated: 0 });

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query(
          "insert into events (slug, title, starts_at, status) values ('staff-event', 'Staff', now(), 'draft')",
        ),
      ),
      'row-level security',
    );
  });
});

describe('customers, events, contact, enquiries and rate limiting', () => {
  it('updates customer details with validation', async () => {
    const customerId = await insertCustomer();
    const updated = await runAs('authenticated', STAFF_ID, async (client) => {
      const result = await client.query('select admin_update_customer($1,$2::jsonb) as c', [
        customerId,
        JSON.stringify({ name: 'Asha R.', email: 'new@example.com', notes: 'Prefers PC' }),
      ]);
      return result.rows[0].c;
    });
    expect(updated).toMatchObject({ name: 'Asha R.', email: 'new@example.com', notes: 'Prefers PC' });

    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_update_customer($1,$2::jsonb)', [customerId, JSON.stringify({ email: 'bad' })]),
      ),
      'INVALID_INPUT',
    );
    await expectDbError(
      runAs('authenticated', STAFF_ID, (client) =>
        client.query('select admin_update_customer($1,$2::jsonb)', [crypto.randomUUID(), JSON.stringify({ name: 'X' })]),
      ),
      'CUSTOMER_NOT_FOUND',
    );
  });

  it('validates event registration rules (published, open, future, capacity, duplicate)', async () => {
    const eventId = (
      await pool.query(
        `insert into events (slug, title, starts_at, status, capacity, registration_open)
         values ('valorant-night', 'Valorant Night', now() + interval '2 days', 'published', 1, true)
         returning id`,
      )
    ).rows[0].id;
    const draftId = (
      await pool.query(
        `insert into events (slug, title, starts_at, status) values ('draft-only', 'Draft Only', now() + interval '2 days', 'draft') returning id`,
      )
    ).rows[0].id;
    const pastId = (
      await pool.query(
        `insert into events (slug, title, starts_at, status) values ('past-event', 'Past', now() - interval '2 days', 'published') returning id`,
      )
    ).rows[0].id;

    const register = (payload: Record<string, unknown>) =>
      runAs('service_role', null, async (client) => {
        const result = await client.query('select register_for_event($1::jsonb) as r', [JSON.stringify(payload)]);
        return result.rows[0].r;
      });

    const first = await register({ event_id: eventId, name: 'Asha', phone: '9876543210', email: 'asha@example.com' });
    expect(first).toMatchObject({ status: 'new', event_id: eventId });
    await expectDbError(
      register({ event_id: eventId, name: 'Asha', phone: '9876543210' }),
      'ALREADY_REGISTERED',
    );
    await expectDbError(
      register({ event_id: eventId, name: 'Ravi', phone: '9123456780' }),
      'EVENT_FULL',
    );
    await expectDbError(
      register({ event_id: draftId, name: 'Ravi', phone: '9123456780' }),
      'EVENT_NOT_FOUND',
    );
    await expectDbError(
      register({ event_id: pastId, name: 'Ravi', phone: '9123456780' }),
      'REGISTRATION_CLOSED',
    );
    await pool.query('update events set registration_open = false where id = $1', [eventId]);
    await expectDbError(
      register({ event_id: eventId, name: 'Ravi', phone: '9123456780' }),
      'REGISTRATION_CLOSED',
    );
    await expectDbError(
      register({ event_id: eventId, name: 'Ravi', phone: 'bad-phone' }),
      'INVALID_PHONE',
    );
    await expectDbError(
      register({ event_id: eventId, name: '', phone: '9123456780' }),
      'INVALID_INPUT',
    );

    const anonVisible = await runAs('anon', null, async (client) => {
      const result = await client.query('select title from events order by title');
      return result.rows.map((r) => r.title);
    });
    expect(anonVisible).toEqual(['Past', 'Valorant Night']);
  });

  it('accepts contact messages and membership enquiries with validation', async () => {
    const contact = await runAs('service_role', null, async (client) => {
      const result = await client.query('select submit_contact_message($1::jsonb) as r', [
        JSON.stringify({ name: 'Asha', phone: '9876543210', email: 'asha@example.com', subject: 'VR', message: 'Do you have VR today?' }),
      ]);
      return result.rows[0].r;
    });
    expect(contact.status).toBe('new');

    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_contact_message($1::jsonb)', [JSON.stringify({ name: 'Asha', message: 'No contact info' })]),
      ),
      'INVALID_INPUT',
    );
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_contact_message($1::jsonb)', [
          JSON.stringify({ name: 'Asha', phone: '123', message: 'Bad phone' }),
        ]),
      ),
      'INVALID_PHONE',
    );
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_contact_message($1::jsonb)', [
          JSON.stringify({ name: 'Asha', email: 'bad', message: 'Bad email' }),
        ]),
      ),
      'INVALID_INPUT',
    );

    const enquiry = await runAs('service_role', null, async (client) => {
      const result = await client.query('select submit_membership_enquiry($1::jsonb) as r', [
        JSON.stringify({ name: 'Asha', phone: '9876543210', plan_id: PLAN.pro, message: 'Interested in Pro' }),
      ]);
      return result.rows[0].r;
    });
    expect(enquiry.status).toBe('new');
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_membership_enquiry($1::jsonb)', [
          JSON.stringify({ name: 'Asha', phone: '9876543210', plan_id: crypto.randomUUID() }),
        ]),
      ),
      'PLAN_NOT_FOUND',
    );
    await expectDbError(
      runAs('service_role', null, (client) =>
        client.query('select submit_membership_enquiry($1::jsonb)', [JSON.stringify({ name: 'Asha', phone: '123' })]),
      ),
      'INVALID_PHONE',
    );

    const staffUpdate = await runAs('authenticated', STAFF_ID, async (client) => {
      const msg = await client.query("update contact_messages set status = 'closed' returning status");
      const enq = await client.query("update membership_enquiries set status = 'contacted' returning status");
      return { msg: msg.rows[0]?.status, enq: enq.rows[0]?.status };
    });
    expect(staffUpdate).toEqual({ msg: 'closed', enq: 'contacted' });
  });

  it('rate limits requests atomically and only via service role', async () => {
    const check = () =>
      runAs('service_role', null, async (client) => {
        const result = await client.query("select check_rate_limit('ip:1.2.3.4', 2, 3600) as allowed");
        return result.rows[0].allowed;
      });
    expect(await check()).toBe(true);
    expect(await check()).toBe(true);
    expect(await check()).toBe(false);
    await expectDbError(
      runAs('service_role', null, (client) => client.query("select check_rate_limit('x', 0, 60)")),
      'INVALID_INPUT',
    );
    await expectDbError(
      runAs('anon', null, (client) => client.query("select check_rate_limit('x', 2, 60)")),
      'permission denied',
    );
  });
});
