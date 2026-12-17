import type { Page, Route } from '@playwright/test';

/**
 * Self-contained frontend mock for Playwright E2E tests. It intercepts the
 * browser's Supabase REST/Auth traffic, Turnstile (through the "dev-bypass"
 * site key), and Cloudflare Pages Functions under /api/**. No Docker, no
 * Supabase local stack and no network access are required.
 */

export const ZONE_IDS = {
  pc: '11111111-1111-4111-8111-111111111101',
  console: '11111111-1111-4111-8111-111111111102',
  vr: '11111111-1111-4111-8111-111111111103',
} as const;

export const DURATION_IDS = {
  pc60: '22222222-2222-4222-8222-222222222101',
  console60: '22222222-2222-4222-8222-222222222102',
  vr20: '22222222-2222-4222-8222-222222222103',
} as const;

export const PLAN_IDS = {
  starter: '33333333-3333-4333-8333-333333333101',
  pro: '33333333-3333-4333-8333-333333333102',
  elite: '33333333-3333-4333-8333-333333333103',
} as const;

export const PROFILE_IDS = {
  owner: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  staff: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
} as const;

export const TEST_PASSWORD = 'password123';

const SETTINGS: Record<string, unknown> = {
  business_name: 'Node Gaming Hub',
  timezone: 'Asia/Kolkata',
  phone: '+91 98765 43210',
  whatsapp_number: '9876543210',
  email: 'hello@nodegaminghub.example',
  address: '42 MG Road, Bengaluru',
  map_url: '',
  instagram_url: '',
  upi_id: 'nodegaminghub@upi',
  upi_name: 'Node Gaming Hub',
  hold_minutes: 30,
  slot_interval_minutes: 30,
  max_advance_days: 14,
  min_notice_minutes: 15,
  cancellation_notice_hours: 2,
};

const SITE_CONTENT: Record<string, unknown> = {
  hero: {
    eyebrow: 'PC • Console • VR',
    title_line1: 'Enter the',
    title_line2: 'Node.',
    subtitle:
      "Your squad's home ground for high-refresh PC gaming, console couch battles and VR sessions. Lock in a slot, bring your friends and play until midnight.",
    primary_cta: 'Book a slot',
    secondary_cta: 'Explore memberships',
    highlights: ['PC Arena', 'Console Lounge', 'VR Zone', 'Tournaments'],
  },
  footer: {
    note: 'PC gaming, console lounge and VR sessions under one roof.',
  },
  privacy_policy: {
    updated_on: '2026-01-01',
    sections: [
      {
        heading: 'Information we collect',
        body: 'We collect the name, mobile number and optional email you provide when booking or contacting us.',
      },
      {
        heading: 'How we use it',
        body: 'We use your details only to manage bookings, memberships and enquiries. We never sell customer data.',
      },
    ],
  },
  booking_terms: {
    updated_on: '2026-01-01',
    sections: [
      {
        heading: 'Bookings & holds',
        body: 'Online bookings are held temporarily until confirmed by our team. Please arrive on time for your session.',
      },
      {
        heading: 'Payments',
        body: 'Pay at the venue or pay directly by UPI. UPI references are verified manually by our team.',
      },
    ],
  },
};

const ZONES = [
  {
    id: ZONE_IDS.pc,
    slug: 'pc-arena',
    name: 'PC Arena',
    tagline: 'High-refresh rigs for shooters, battle royale and esports.',
    description:
      'Squad up on dedicated gaming PCs built for competitive play. Each player gets their own rig, so bring the whole squad.',
    equipment: 'Gaming PCs with high-refresh monitors, mechanical keyboards, gaming mice and headsets.',
    features: ['High-refresh displays', 'Gaming peripherals', 'Squad seating', 'Popular for esports'],
    image_url: null,
    accent: 'violet',
    min_players: 1,
    max_players: 5,
    players_per_resource: 1,
    sort_order: 1,
    is_active: true,
  },
  {
    id: ZONE_IDS.console,
    slug: 'console-lounge',
    name: 'Console Lounge',
    tagline: 'Couch battles for 2–4 players on the big screen.',
    description:
      'Grab the couch and settle it on the big screen. One booking covers a console and its seating for your group.',
    equipment: 'Current-generation consoles with controllers and a large-screen display.',
    features: ['Big-screen play', 'Up to 4 players per console', 'Couch seating', 'Great for groups'],
    image_url: null,
    accent: 'cyan',
    min_players: 2,
    max_players: 4,
    players_per_resource: 4,
    sort_order: 2,
    is_active: true,
  },
  {
    id: ZONE_IDS.vr,
    slug: 'vr-zone',
    name: 'VR Zone',
    tagline: 'Step inside the game with an immersive VR session.',
    description: 'Short, intense VR sessions on dedicated headsets. A perfect add-on to your visit or a first taste of VR.',
    equipment: 'Dedicated VR headsets with tracked controllers and a clear play area.',
    features: ['Immersive VR', 'Staff-assisted setup', 'Short sessions', 'Great for first-timers'],
    image_url: null,
    accent: 'magenta',
    min_players: 1,
    max_players: 1,
    players_per_resource: 1,
    sort_order: 3,
    is_active: true,
  },
];

const DURATIONS = [
  {
    id: DURATION_IDS.pc60,
    zone_id: ZONE_IDS.pc,
    minutes: 60,
    price_paise: 10000,
    label: '1 hour',
    is_active: true,
    sort_order: 1,
  },
  {
    id: DURATION_IDS.console60,
    zone_id: ZONE_IDS.console,
    minutes: 60,
    price_paise: 15000,
    label: '1 hour',
    is_active: true,
    sort_order: 1,
  },
  {
    id: DURATION_IDS.vr20,
    zone_id: ZONE_IDS.vr,
    minutes: 20,
    price_paise: 25000,
    label: '20 minutes',
    is_active: true,
    sort_order: 1,
  },
];

const RESOURCES = [
  { id: 'r-pc1', zone_id: ZONE_IDS.pc, code: 'PC-01', name: 'PC Rig 01', is_active: true, sort_order: 1 },
  { id: 'r-pc2', zone_id: ZONE_IDS.pc, code: 'PC-02', name: 'PC Rig 02', is_active: true, sort_order: 2 },
  { id: 'r-pc3', zone_id: ZONE_IDS.pc, code: 'PC-03', name: 'PC Rig 03', is_active: true, sort_order: 3 },
  { id: 'r-pc4', zone_id: ZONE_IDS.pc, code: 'PC-04', name: 'PC Rig 04', is_active: true, sort_order: 4 },
  { id: 'r-pc5', zone_id: ZONE_IDS.pc, code: 'PC-05', name: 'PC Rig 05', is_active: true, sort_order: 5 },
  { id: 'r-con1', zone_id: ZONE_IDS.console, code: 'CONSOLE-01', name: 'Console 01', is_active: true, sort_order: 1 },
  { id: 'r-con2', zone_id: ZONE_IDS.console, code: 'CONSOLE-02', name: 'Console 02', is_active: true, sort_order: 2 },
  { id: 'r-vr1', zone_id: ZONE_IDS.vr, code: 'VR-01', name: 'VR Headset 01', is_active: true, sort_order: 1 },
  { id: 'r-vr2', zone_id: ZONE_IDS.vr, code: 'VR-02', name: 'VR Headset 02', is_active: true, sort_order: 2 },
];

const PLANS = [
  {
    id: PLAN_IDS.starter,
    slug: 'starter',
    name: 'Starter',
    description: 'A great way to start gaming with prepaid hours.',
    price_paise: 100000,
    minutes: 1200,
    validity_days: 30,
    features: ['All gaming zones', 'Use across any session', 'Member priority seating'],
    is_popular: false,
    is_active: true,
    sort_order: 1,
  },
  {
    id: PLAN_IDS.pro,
    slug: 'pro',
    name: 'Pro',
    description: 'Our most popular plan for regular players.',
    price_paise: 200000,
    minutes: 3000,
    validity_days: 30,
    features: ['All gaming zones', 'Use across any session', 'Member priority seating'],
    is_popular: true,
    is_active: true,
    sort_order: 2,
  },
  {
    id: PLAN_IDS.elite,
    slug: 'elite',
    name: 'Elite',
    description: 'Maximum hours for the true regulars.',
    price_paise: 400000,
    minutes: 7200,
    validity_days: 30,
    features: ['All gaming zones', 'Use across any session', 'Member priority seating'],
    is_popular: false,
    is_active: true,
    sort_order: 3,
  },
];

const PROMOTIONS = [
  {
    id: '44444444-4444-4444-8444-444444444101',
    name: 'Happy Hours',
    description: '10% off sessions starting between 5 PM and 7 PM, Monday to Friday.',
    discount_type: 'percent',
    discount_value: 10,
    min_players: 1,
    min_subtotal_paise: 0,
    days_of_week: [1, 2, 3, 4, 5],
    start_minute: 1020,
    end_minute: 1140,
    max_discount_paise: null,
    starts_on: null,
    ends_on: null,
    is_active: true,
    sort_order: 1,
  },
  {
    id: '44444444-4444-4444-8444-444444444102',
    name: 'Squad of 8+',
    description: '10% off when your group has 8 or more players.',
    discount_type: 'percent',
    discount_value: 10,
    min_players: 8,
    min_subtotal_paise: 0,
    days_of_week: null,
    start_minute: null,
    end_minute: null,
    max_discount_paise: null,
    starts_on: null,
    ends_on: null,
    is_active: true,
    sort_order: 2,
  },
  {
    id: '44444444-4444-4444-8444-444444444103',
    name: 'Squad of 12+',
    description: '15% off when your group has 12 or more players.',
    discount_type: 'percent',
    discount_value: 15,
    min_players: 12,
    min_subtotal_paise: 0,
    days_of_week: null,
    start_minute: null,
    end_minute: null,
    max_discount_paise: null,
    starts_on: null,
    ends_on: null,
    is_active: true,
    sort_order: 3,
  },
];

const OPENING_HOURS = [
  { day_of_week: 0, is_closed: false, open_minute: 660, close_minute: 1440 },
  { day_of_week: 1, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 2, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 3, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 4, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 5, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 6, is_closed: false, open_minute: 660, close_minute: 1440 },
];

const now = Date.now();
const EVENT_START = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();

const EVENTS = [
  {
    id: 'evt-valorant-night',
    slug: 'valorant-night',
    title: 'Valorant Night',
    summary: '5v5 community tournament with a ₹2,000 prize pool.',
    description: 'Bring your squad for a night of competitive Valorant. Limited to 16 players.',
    event_type: 'tournament',
    starts_at: EVENT_START,
    ends_at: null,
    venue_info: 'Node Gaming Hub — PC Arena',
    entry_fee_paise: 20000,
    capacity: 16,
    registration_open: true,
    image_url: null,
    status: 'published',
    is_featured: true,
  },
];

const GALLERY = [
  {
    id: 'gal-1',
    title: 'PC Arena after dark',
    caption: 'Five high-refresh rigs ready for the evening rush.',
    image_url: '/favicon.svg',
    storage_path: null,
    category: 'PC Arena',
    sort_order: 1,
    is_published: true,
  },
  {
    id: 'gal-2',
    title: 'Console Lounge',
    caption: 'The big screen couch setup.',
    image_url: '/favicon.svg',
    storage_path: null,
    category: 'Console Lounge',
    sort_order: 2,
    is_published: true,
  },
];

const PROFILES = [
  {
    id: PROFILE_IDS.owner,
    email: 'owner@test.local',
    full_name: 'Hub Owner',
    role: 'owner',
    is_active: true,
    created_at: new Date(now - 30 * 864e5).toISOString(),
  },
  {
    id: PROFILE_IDS.staff,
    email: 'staff@test.local',
    full_name: 'Desk Staff',
    role: 'staff',
    is_active: true,
    created_at: new Date(now - 15 * 864e5).toISOString(),
  },
];

const DEMO_BOOKING = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  reference: 'NGH-DEMO01',
  status: 'confirmed',
  source: 'online',
  customer_name: 'Asha Rao',
  customer_phone: '9876543210',
  customer_email: 'asha@example.com',
  players: 2,
  unit_count: 2,
  starts_at: new Date(now + 45 * 60 * 1000).toISOString(),
  ends_at: new Date(now + 105 * 60 * 1000).toISOString(),
  subtotal_paise: 20000,
  discount_paise: 0,
  total_paise: 20000,
  amount_paid_paise: 20000,
  balance_paise: 0,
  payment_method: 'pay_at_venue',
  payment_status: 'paid',
  promotion_name: null,
  membership_id: null,
  membership_minutes: 0,
  membership_deducted: false,
  customer_notes: null,
  admin_notes: null,
  cancelled_reason: null,
  expires_at: null,
  checked_in_at: null,
  completed_at: null,
  cancelled_at: null,
  created_at: new Date(now - 60 * 60 * 1000).toISOString(),
  zone: { id: ZONE_IDS.pc, name: 'PC Arena', slug: 'pc-arena', accent: 'violet' },
  duration: { id: DURATION_IDS.pc60, minutes: 60, label: '1 hour' },
  resources: [
    { id: 'r-pc1', code: 'PC-01', name: 'PC Rig 01' },
    { id: 'r-pc2', code: 'PC-02', name: 'PC Rig 02' },
  ],
  payments: [
    {
      id: 'pay-demo-1',
      amount_paise: 20000,
      method: 'cash',
      reference: null,
      status: 'verified',
      notes: 'Paid at desk',
      created_at: new Date(now - 30 * 60 * 1000).toISOString(),
      verified_at: new Date(now - 30 * 60 * 1000).toISOString(),
    },
  ],
  booking_resources: [
    { resource: { id: 'r-pc1', code: 'PC-01', name: 'PC Rig 01' }, is_active: true },
    { resource: { id: 'r-pc2', code: 'PC-02', name: 'PC Rig 02' }, is_active: true },
  ],
  booking_status_history: [
    {
      id: 1,
      from_status: null,
      to_status: 'pending',
      reason: 'Booked online',
      created_at: new Date(now - 60 * 60 * 1000).toISOString(),
    },
    {
      id: 2,
      from_status: 'pending',
      to_status: 'confirmed',
      reason: 'Confirmed by staff',
      created_at: new Date(now - 40 * 60 * 1000).toISOString(),
    },
  ],
};

const DEMO_PENDING_PAYMENT = {
  id: 'pay-demo-2',
  booking_id: DEMO_BOOKING.id,
  membership_id: null,
  customer_id: null,
  amount_paise: 15000,
  method: 'upi',
  reference: 'UTR-E2E-001',
  status: 'pending_verification',
  notes: 'Submitted by customer',
  created_at: new Date(now - 10 * 60 * 1000).toISOString(),
  verified_at: null,
  booking: { reference: 'NGH-UPI001', customer_name: 'Ravi Kumar' },
  membership: null,
};

const DEMO_VERIFIED_PAYMENT = {
  id: 'pay-demo-3',
  booking_id: DEMO_BOOKING.id,
  membership_id: null,
  customer_id: null,
  amount_paise: 20000,
  method: 'cash',
  reference: null,
  status: 'verified',
  notes: 'Paid at desk',
  created_at: new Date(now - 30 * 60 * 1000).toISOString(),
  verified_at: new Date(now - 30 * 60 * 1000).toISOString(),
  booking: { reference: DEMO_BOOKING.reference, customer_name: DEMO_BOOKING.customer_name },
  membership: null,
};

const DEMO_MEMBERSHIP = {
  id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  customer_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  plan_id: PLAN_IDS.pro,
  member_code: 'NGH-ABC123',
  status: 'active',
  balance_minutes: 3000,
  purchased_minutes: 3000,
  starts_at: new Date(now - 2 * 864e5).toISOString(),
  expires_at: new Date(now + 28 * 864e5).toISOString(),
  created_at: new Date(now - 2 * 864e5).toISOString(),
  customer: { id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', name: 'Asha Rao', phone: '9876543210', email: 'asha@example.com' },
  plan: { id: PLAN_IDS.pro, name: 'Pro', minutes: 3000, price_paise: 200000, validity_days: 30 },
};

const TABLES: Record<string, Record<string, unknown>[]> = {
  settings: Object.entries(SETTINGS).map(([key, value]) => ({ key, value })),
  site_content: Object.entries(SITE_CONTENT).map(([key, value]) => ({ key, value })),
  zones: ZONES,
  zone_durations: DURATIONS,
  resources: RESOURCES,
  plans: PLANS,
  promotions: PROMOTIONS,
  opening_hours: OPENING_HOURS,
  events: EVENTS,
  gallery_items: GALLERY,
  profiles: PROFILES,
  bookings: [DEMO_BOOKING],
  payments: [DEMO_PENDING_PAYMENT, DEMO_VERIFIED_PAYMENT],
  memberships: [DEMO_MEMBERSHIP],
  customers: [
    {
      id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      name: 'Asha Rao',
      phone: '9876543210',
      email: 'asha@example.com',
      notes: null,
      created_at: new Date(now - 2 * 864e5).toISOString(),
      updated_at: new Date(now - 2 * 864e5).toISOString(),
    },
  ],
  contact_messages: [],
  membership_enquiries: [],
  event_registrations: [],
  closures: [],
  audit_logs: [],
  staff_invites: [],
};

interface BookingRequestBody {
  zone_id: string;
  duration_id: string;
  players: number;
  starts_at: string;
  name: string;
  phone: string;
  email?: string;
  payment_method: string;
  membership_code?: string;
  customer_notes?: string;
  idempotency_key?: string;
  turnstile_token?: string;
}

export interface MockOptions {
  /** Fail the next booking creation with this API error code/status. */
  bookingFailure?: { status: number; code: string; message: string } | null;
}

export interface MockState {
  apiRequests: { method: string; path: string; body: Record<string, unknown> | null }[];
  bookingRequests: BookingRequestBody[];
  /** Mutable copy of the last online booking created through the mock API. */
  createdBooking: Record<string, unknown> | null;
}

function istIso(dateKey: string, time: string): string {
  return new Date(`${dateKey}T${time}:00+05:30`).toISOString();
}

function normalisePhone(value: unknown): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function filterRows(rows: Record<string, unknown>[], params: URLSearchParams): Record<string, unknown>[] {
  let result = rows;
  for (const [key, value] of params.entries()) {
    if (['select', 'order', 'limit', 'offset', 'apikey'].includes(key)) continue;
    if (value.startsWith('eq.')) {
      const target = value.slice(3);
      result = result.filter((row) => String(row[key]) === target);
    } else if (value.startsWith('in.(')) {
      const values = value
        .slice(4, -1)
        .split(',')
        .map((item) => item.replace(/^"|"$/g, ''));
      result = result.filter((row) => values.includes(String(row[key])));
    }
  }
  return result;
}

function makeSession(profile: (typeof PROFILES)[number]) {
  const issuedAt = Math.floor(Date.now() / 1000);
  return {
    access_token: `test-access-token-${profile.id}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: issuedAt + 3600,
    refresh_token: `test-refresh-token-${profile.id}`,
    user: {
      id: profile.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: profile.email,
      email_confirmed_at: new Date(now - 864e5).toISOString(),
      phone: '',
      confirmed_at: new Date(now - 864e5).toISOString(),
      last_sign_in_at: new Date(now).toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: profile.full_name },
      identities: [],
      created_at: new Date(now - 30 * 864e5).toISOString(),
      updated_at: new Date(now).toISOString(),
    },
  };
}

function json(route: Route, status: number, body: unknown, extraHeaders: Record<string, string> = {}) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: extraHeaders,
    body: JSON.stringify(body),
  });
}

export async function installBackendMocks(page: Page, options: MockOptions = {}): Promise<MockState> {
  const state: MockState = {
    apiRequests: [],
    bookingRequests: [],
    createdBooking: null,
  };

  // Supabase REST (tables + RPCs).
  await page.route(/\/rest\/v1\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }

    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const fn = url.pathname.split('/').pop() ?? '';
      if (fn === 'admin_run_maintenance') {
        await json(route, 200, { expired_bookings: 0, expired_memberships: 0 });
        return;
      }
      await json(route, 200, {});
      return;
    }

    const table = url.pathname.replace('/rest/v1/', '');
    const rows = TABLES[table] ?? [];
    const filtered = filterRows(rows, url.searchParams);

    if (method === 'HEAD') {
      await route.fulfill({
        status: 200,
        headers: {
          'content-range': `0-0/${filtered.length}`,
          'content-type': 'application/json',
        },
        body: '',
      });
      return;
    }

    if (method === 'GET') {
      await json(route, 200, filtered);
      return;
    }

    // Mutations are not exercised by the smoke tests; acknowledge them cleanly.
    await json(route, 201, method === 'DELETE' ? [] : filtered[0] ?? {}, {
      preference: 'return=representation',
    });
    void body;
  });

  // Supabase Auth.
  await page.route(/\/auth\/v1\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (url.pathname === '/auth/v1/token') {
      let body: { email?: string; password?: string } = {};
      try {
        body = request.postDataJSON() as { email?: string; password?: string };
      } catch {
        body = {};
      }
      const email = (body.email ?? '').trim().toLowerCase();
      const profile = PROFILES.find((item) => item.email === email);
      if (!profile || body.password !== TEST_PASSWORD) {
        await json(route, 400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
          msg: 'Invalid login credentials',
        });
        return;
      }
      await json(route, 200, makeSession(profile));
      return;
    }

    if (url.pathname === '/auth/v1/user') {
      await json(route, 200, makeSession(PROFILES[0]).user);
      return;
    }

    if (url.pathname === '/auth/v1/logout' || method === 'DELETE') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  // Cloudflare Pages Functions under /api/**.
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    let body: Record<string, unknown> | null = null;
    try {
      body = (request.postDataJSON() as Record<string, unknown>) ?? null;
    } catch {
      body = null;
    }
    state.apiRequests.push({ method, path: url.pathname, body });

    if (url.pathname === '/api/availability' && method === 'POST' && body) {
      const date = String(body.date ?? '');
      const durationMinutes = Number(body.duration_minutes ?? 60);
      const players = Number(body.players ?? 1);
      const zone = ZONES.find((item) => item.id === body.zone_id) ?? ZONES[0];
      const units = Math.ceil(players / zone.players_per_resource);
      const slots = ['18:00', '19:00', '20:00'].map((time) => {
        const startsAt = istIso(date, time);
        const endsAt = new Date(new Date(startsAt).getTime() + durationMinutes * 60_000).toISOString();
        return {
          starts_at: startsAt,
          ends_at: endsAt,
          available: true,
          units_available: 5,
          units_required: units,
        };
      });
      await json(route, 200, {
        availability: {
          date,
          closed: false,
          reason: null,
          duration_minutes: durationMinutes,
          units_required: units,
          slots,
        },
      });
      return;
    }

    if (url.pathname === '/api/quote' && method === 'POST' && body) {
      const zone = ZONES.find((item) => item.id === body.zone_id) ?? ZONES[0];
      const duration = DURATIONS.find((item) => item.id === body.duration_id) ?? DURATIONS[0];
      const players = Number(body.players ?? 1);
      const units = Math.ceil(players / zone.players_per_resource);
      const subtotal = duration.price_paise * units;
      await json(route, 200, {
        quote: {
          zone_id: zone.id,
          duration_id: duration.id,
          duration_minutes: duration.minutes,
          players,
          unit_count: units,
          unit_price_paise: duration.price_paise,
          subtotal_paise: subtotal,
          discount_paise: 0,
          total_paise: subtotal,
          promotion_name: null,
        },
      });
      return;
    }

    if (url.pathname === '/api/bookings' && method === 'POST' && body) {
      const payload = body as unknown as BookingRequestBody;
      state.bookingRequests.push(payload);
      if (options.bookingFailure) {
        await json(route, options.bookingFailure.status, {
          error: { code: options.bookingFailure.code, message: options.bookingFailure.message },
        });
        return;
      }
      const zone = ZONES.find((item) => item.id === payload.zone_id) ?? ZONES[0];
      const duration = DURATIONS.find((item) => item.id === payload.duration_id) ?? DURATIONS[0];
      const players = Number(payload.players ?? 1);
      const units = Math.ceil(players / zone.players_per_resource);
      const subtotal = duration.price_paise * units;
      const startsAt = payload.starts_at;
      const endsAt = new Date(new Date(startsAt).getTime() + duration.minutes * 60_000).toISOString();
      const paymentMethod = payload.membership_code?.trim() ? 'membership' : payload.payment_method;
      const zoneResources = RESOURCES.filter((item) => item.zone_id === zone.id).slice(0, units);
      const booking = {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
        reference: 'NGH-E2E123',
        status: 'pending',
        source: 'online',
        customer_name: payload.name,
        customer_phone: normalisePhone(payload.phone),
        customer_email: payload.email || null,
        players,
        unit_count: units,
        starts_at: startsAt,
        ends_at: endsAt,
        subtotal_paise: subtotal,
        discount_paise: 0,
        total_paise: subtotal,
        amount_paid_paise: 0,
        balance_paise: paymentMethod === 'membership' ? 0 : subtotal,
        payment_method: paymentMethod,
        payment_status: 'unpaid',
        promotion_name: null,
        membership_id: null,
        membership_minutes: 0,
        membership_deducted: false,
        customer_notes: payload.customer_notes || null,
        admin_notes: null,
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        checked_in_at: null,
        completed_at: null,
        cancelled_at: null,
        cancelled_reason: null,
        created_at: new Date().toISOString(),
        zone: { id: zone.id, name: zone.name, slug: zone.slug, accent: zone.accent },
        duration: { id: duration.id, minutes: duration.minutes, label: duration.label },
        resources: zoneResources.map((item) => ({ id: item.id, code: item.code, name: item.name })),
        payments: [],
      };
      state.createdBooking = booking;
      await json(route, 201, { booking });
      return;
    }

    if (url.pathname.startsWith('/api/bookings/') && method === 'GET') {
      const reference = decodeURIComponent(url.pathname.replace('/api/bookings/', ''));
      const booking = state.createdBooking;
      if (booking && String(booking.reference).toUpperCase() === reference.toUpperCase()) {
        await json(route, 200, { booking });
        return;
      }
      await json(route, 404, {
        error: { code: 'BOOKING_NOT_FOUND', message: 'We could not find a booking matching those details.' },
      });
      return;
    }

    if (url.pathname === '/api/payments/upi-reference' && method === 'POST' && body) {
      const booking = state.createdBooking;
      if (!booking) {
        await json(route, 404, {
          error: { code: 'BOOKING_NOT_FOUND', message: 'We could not find a booking matching those details.' },
        });
        return;
      }
      const updated = {
        ...booking,
        payment_status: 'pending_verification',
      };
      state.createdBooking = updated;
      await json(route, 200, { booking: updated });
      return;
    }

    if (url.pathname === '/api/contact' && method === 'POST') {
      await json(route, 201, { ok: true });
      return;
    }

    if (url.pathname === '/api/memberships/enquiry' && method === 'POST') {
      await json(route, 201, { ok: true });
      return;
    }

    if (url.pathname === '/api/events/register' && method === 'POST') {
      await json(route, 201, { registration: { id: 'reg-1', status: 'new' } });
      return;
    }

    await json(route, 404, { error: { code: 'NOT_FOUND', message: 'Mock endpoint not found.' } });
  });

  return state;
}
