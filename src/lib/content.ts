import type { ContentMap, SettingsMap } from './types';

export interface HeroContent {
  eyebrow: string;
  title_line1: string;
  title_line2: string;
  subtitle: string;
  primary_cta: string;
  secondary_cta: string;
  highlights: string[];
}

export interface HowStep {
  title: string;
  body: string;
}

export interface HomeContent {
  zones_eyebrow: string;
  zones_title: string;
  zones_subtitle: string;
  how_eyebrow: string;
  how_title: string;
  how_steps: HowStep[];
  membership_eyebrow: string;
  membership_title: string;
  membership_subtitle: string;
  events_eyebrow: string;
  events_title: string;
  events_subtitle: string;
  faq_eyebrow: string;
  faq_title: string;
  cta_title: string;
  cta_subtitle: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface LegalSection {
  heading: string;
  body: string;
}

export interface LegalContent {
  updated_on: string;
  sections: LegalSection[];
}

export interface FooterContent {
  note: string;
}

export const DEFAULT_HERO: HeroContent = {
  eyebrow: 'PC • Console • VR',
  title_line1: 'Enter the',
  title_line2: 'Node.',
  subtitle:
    "Your squad's home ground for high-refresh PC gaming, console couch battles and VR sessions. Lock in a slot and play until midnight.",
  primary_cta: 'Book a slot',
  secondary_cta: 'Explore memberships',
  highlights: ['PC Arena', 'Console Lounge', 'VR Zone', 'Tournaments'],
};

export const DEFAULT_HOME: HomeContent = {
  zones_eyebrow: 'Choose your zone',
  zones_title: 'Three zones. Zero lag.',
  zones_subtitle: 'Pick the setup that fits your squad. Every zone is booked by real equipment, so your slot is held just for you.',
  how_eyebrow: 'How it works',
  how_title: 'From booking to game over in three steps',
  how_steps: [
    {
      title: 'Pick your zone & time',
      body: 'Choose a zone, squad size, session length and an available start time. You will only see slots with free equipment.',
    },
    {
      title: 'Confirm your details',
      body: 'Book as a guest with your name and mobile number. Use a membership code if you have prepaid hours.',
    },
    {
      title: 'Show up & play',
      body: 'We hold your reservation while our team confirms it. Pay at the venue or via UPI, then check in at the desk.',
    },
  ],
  membership_eyebrow: 'Membership',
  membership_title: 'Level up your hours',
  membership_subtitle: 'Prepaid gaming hours valid across all zones. Use them any time during your plan validity.',
  events_eyebrow: 'Events & tournaments',
  events_title: 'Compete. Squad up. Win.',
  events_subtitle: 'Tournaments, community nights and special offers at the hub.',
  faq_eyebrow: 'Good to know',
  faq_title: 'Common questions',
  cta_title: 'Ready to lock in your slot?',
  cta_subtitle: 'Book online in under a minute. No account needed.',
};

export const DEFAULT_FAQ: FaqItem[] = [
  {
    question: 'How do I book a slot?',
    answer:
      'Use the Book a slot page. Choose your zone, players, session length, date and an available time, then enter your name and mobile number.',
  },
  {
    question: 'Do I need an account to book?',
    answer: 'No. Bookings are guest-friendly and only require your name and mobile number so we can confirm your visit.',
  },
];

export const DEFAULT_LEGAL: LegalContent = {
  updated_on: '',
  sections: [{ heading: 'Policy', body: 'This policy is being updated. Please contact the hub for details.' }],
};

export const DEFAULT_FOOTER: FooterContent = {
  note: 'PC gaming, console lounge and VR sessions under one roof.',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function strAllowEmpty(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function stringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const items = value.filter((item): item is string => typeof item === 'string');
  return items.length ? items : fallback;
}

export function getHero(content: ContentMap): HeroContent {
  const raw = asRecord(content.hero);
  return {
    eyebrow: str(raw.eyebrow, DEFAULT_HERO.eyebrow),
    title_line1: str(raw.title_line1, DEFAULT_HERO.title_line1),
    title_line2: str(raw.title_line2, DEFAULT_HERO.title_line2),
    subtitle: str(raw.subtitle, DEFAULT_HERO.subtitle),
    primary_cta: str(raw.primary_cta, DEFAULT_HERO.primary_cta),
    secondary_cta: str(raw.secondary_cta, DEFAULT_HERO.secondary_cta),
    highlights: stringArray(raw.highlights, DEFAULT_HERO.highlights),
  };
}

export function getHomeContent(content: ContentMap): HomeContent {
  const raw = asRecord(content.home);
  const steps = Array.isArray(raw.how_steps)
    ? (raw.how_steps as unknown[])
        .map((item) => {
          const rec = asRecord(item);
          return { title: str(rec.title, ''), body: str(rec.body, '') };
        })
        .filter((item) => item.title && item.body)
    : [];
  return {
    zones_eyebrow: str(raw.zones_eyebrow, DEFAULT_HOME.zones_eyebrow),
    zones_title: str(raw.zones_title, DEFAULT_HOME.zones_title),
    zones_subtitle: str(raw.zones_subtitle, DEFAULT_HOME.zones_subtitle),
    how_eyebrow: str(raw.how_eyebrow, DEFAULT_HOME.how_eyebrow),
    how_title: str(raw.how_title, DEFAULT_HOME.how_title),
    how_steps: steps.length ? steps : DEFAULT_HOME.how_steps,
    membership_eyebrow: str(raw.membership_eyebrow, DEFAULT_HOME.membership_eyebrow),
    membership_title: str(raw.membership_title, DEFAULT_HOME.membership_title),
    membership_subtitle: str(raw.membership_subtitle, DEFAULT_HOME.membership_subtitle),
    events_eyebrow: str(raw.events_eyebrow, DEFAULT_HOME.events_eyebrow),
    events_title: str(raw.events_title, DEFAULT_HOME.events_title),
    events_subtitle: str(raw.events_subtitle, DEFAULT_HOME.events_subtitle),
    faq_eyebrow: str(raw.faq_eyebrow, DEFAULT_HOME.faq_eyebrow),
    faq_title: str(raw.faq_title, DEFAULT_HOME.faq_title),
    cta_title: str(raw.cta_title, DEFAULT_HOME.cta_title),
    cta_subtitle: str(raw.cta_subtitle, DEFAULT_HOME.cta_subtitle),
  };
}

export function getFaq(content: ContentMap): FaqItem[] {
  if (!Array.isArray(content.faq)) return DEFAULT_FAQ;
  const items = (content.faq as unknown[])
    .map((item) => {
      const rec = asRecord(item);
      return { question: str(rec.question, ''), answer: str(rec.answer, '') };
    })
    .filter((item) => item.question && item.answer);
  return items.length ? items : DEFAULT_FAQ;
}

export function getLegal(content: ContentMap, key: 'privacy_policy' | 'booking_terms'): LegalContent {
  const raw = asRecord(content[key]);
  const sections = Array.isArray(raw.sections)
    ? (raw.sections as unknown[])
        .map((item) => {
          const rec = asRecord(item);
          return { heading: str(rec.heading, ''), body: strAllowEmpty(rec.body, '') };
        })
        .filter((item) => item.heading || item.body)
    : [];
  return {
    updated_on: strAllowEmpty(raw.updated_on, DEFAULT_LEGAL.updated_on),
    sections: sections.length ? sections : DEFAULT_LEGAL.sections,
  };
}

export function getFooter(content: ContentMap): FooterContent {
  const raw = asRecord(content.footer);
  return { note: str(raw.note, DEFAULT_FOOTER.note) };
}

export const DEFAULT_SETTINGS: Record<string, string | number> = {
  business_name: 'Node Gaming Hub',
  timezone: 'Asia/Kolkata',
  phone: '',
  whatsapp_number: '',
  email: '',
  address: '',
  map_url: '',
  instagram_url: '',
  upi_id: '',
  upi_name: 'Node Gaming Hub',
  hold_minutes: 30,
  slot_interval_minutes: 30,
  max_advance_days: 14,
  min_notice_minutes: 15,
  cancellation_notice_hours: 2,
};

export function getSettingString(settings: SettingsMap, key: string, fallback = ''): string {
  const value = settings[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (value === null || value === undefined) return fallback;
  return fallback;
}

export function getSettingNumber(settings: SettingsMap, key: string, fallback: number): number {
  const value = settings[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}

export function settingsMapFromRows(rows: { key: string; value: unknown }[]): SettingsMap {
  const map: SettingsMap = {};
  for (const row of rows) map[row.key] = row.value;
  return map;
}
