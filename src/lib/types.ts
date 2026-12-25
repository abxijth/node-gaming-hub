export type Accent = 'violet' | 'cyan' | 'magenta' | 'lime';

export interface ZoneDuration {
  id: string;
  zone_id: string;
  minutes: number;
  price_paise: number;
  label: string | null;
  is_active: boolean;
  is_standard?: boolean;
  sort_order: number;
}

export interface Resource {
  id: string;
  zone_id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface Zone {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  equipment: string | null;
  features: string[];
  image_url: string | null;
  accent: Accent;
  min_players: number;
  max_players: number;
  players_per_resource: number;
  extra_controller_paise?: number;
  max_extra_controllers?: number;
  sort_order: number;
  is_active: boolean;
  durations?: ZoneDuration[];
  resources?: Pick<Resource, 'id' | 'zone_id' | 'code' | 'name'>[];
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price_paise: number;
  minutes: number;
  validity_days: number;
  features: string[];
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface SiteEvent {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  event_type: 'tournament' | 'event' | 'offer';
  starts_at: string;
  ends_at: string | null;
  venue_info: string | null;
  entry_fee_paise: number;
  capacity: number | null;
  registration_open: boolean;
  image_url: string | null;
  status: 'draft' | 'published' | 'cancelled';
  is_featured: boolean;
}

export interface GalleryItem {
  id: string;
  title: string | null;
  caption: string | null;
  image_url: string | null;
  video_url: string | null;
  storage_path: string | null;
  category: string;
  sort_order: number;
  is_published: boolean;
  created_at?: string;
}

export interface OpeningHourRow {
  id?: string;
  day_of_week: number;
  is_closed: boolean;
  open_minute: number;
  close_minute: number;
}

export interface AvailabilitySlot {
  starts_at: string;
  ends_at: string;
  available: boolean;
  units_available: number;
  units_required: number;
}

export interface AvailabilityResponse {
  date: string;
  closed: boolean;
  reason: string | null;
  open_minute?: number;
  close_minute?: number;
  duration_minutes: number;
  units_required: number;
  slots: AvailabilitySlot[];
}

export interface Quote {
  zone_id: string;
  duration_id: string;
  duration_minutes: number;
  players: number;
  unit_count: number;
  unit_price_paise: number;
  controller_charge_paise?: number;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  promotion_name: string | null;
}

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'expired'
  | 'checked_in'
  | 'completed'
  | 'no_show';

export type PaymentStatus = 'unpaid' | 'pending_verification' | 'partial' | 'paid' | 'refunded';

export type PaymentMethod = 'pay_at_venue' | 'upi' | 'cash' | 'card' | 'membership';

export interface BookingPayment {
  id: string;
  amount_paise: number;
  method: string;
  reference: string | null;
  status: 'pending_verification' | 'verified' | 'rejected' | 'refunded';
  notes: string | null;
  created_at: string;
  verified_at: string | null;
}

export interface Booking {
  id: string;
  reference: string;
  status: BookingStatus;
  source: 'online' | 'walk_in' | 'admin';
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  players: number;
  unit_count: number;
  game_id?: string | null;
  game_title?: string | null;
  extra_controllers?: number;
  controller_charge_paise?: number;
  starts_at: string;
  ends_at: string;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  balance_paise: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  promotion_name: string | null;
  membership_id: string | null;
  membership_minutes: number;
  membership_deducted: boolean;
  customer_notes: string | null;
  admin_notes?: string | null;
  expires_at: string | null;
  checked_in_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancelled_reason: string | null;
  created_at: string;
  zone: { id: string; name: string; slug: string; accent: Accent } | null;
  duration: { id: string; minutes: number; label: string | null } | null;
  resources: { id: string; code: string; name: string }[];
  payments?: BookingPayment[];
}

export interface Membership {
  id: string;
  member_code: string;
  status: 'active' | 'expired' | 'exhausted' | 'cancelled';
  balance_minutes: number;
  purchased_minutes: number;
  starts_at: string;
  expires_at: string;
  created_at: string;
  customer: { id: string; name: string; phone: string; email: string | null };
  plan: { id: string; name: string; price_paise: number; minutes: number; validity_days: number };
}

export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_players: number;
  min_subtotal_paise: number;
  days_of_week: number[] | null;
  start_minute: number | null;
  end_minute: number | null;
  max_discount_paise: number | null;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface Payment {
  id: string;
  booking_id: string | null;
  membership_id: string | null;
  customer_id: string | null;
  amount_paise: number;
  method: string;
  reference: string | null;
  status: 'pending_verification' | 'verified' | 'rejected' | 'refunded';
  notes: string | null;
  created_at: string;
  verified_at: string | null;
  booking?: { reference: string; customer_name: string; customer_phone: string | null } | null;
  membership?: { member_code: string } | null;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: 'owner' | 'staff';
  is_active: boolean;
  created_at?: string;
}

export interface EventRegistration {
  id: string;
  event_id: string;
  name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  status: 'new' | 'confirmed' | 'waitlisted' | 'cancelled';
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Closure {
  id: string;
  title: string;
  reason: string | null;
  time_range: string;
  resource_id: string | null;
  zone_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface MembershipTransaction {
  id: number;
  membership_id: string;
  booking_id: string | null;
  type: 'activation' | 'renewal' | 'deduction' | 'refund' | 'adjustment' | 'expiry';
  minutes_delta: number;
  balance_after: number;
  note: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export type SettingsMap = Record<string, unknown>;
export type ContentMap = Record<string, unknown>;
