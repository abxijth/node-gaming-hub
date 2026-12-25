import type { ContentMap, SettingsMap } from './types';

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

export const DEFAULT_FAQ: FaqItem[] = [
  {
    question: 'How do I book a slot?',
    answer:
      'Choose a setup, session length, and available time, then enter your name and mobile number.',
  },
  {
    question: 'Do I need an account to book?',
    answer: 'No. We use your name and mobile number to confirm your booking.',
  },
];

export const DEFAULT_LEGAL: LegalContent = {
  updated_on: '',
  sections: [{ heading: 'Policy', body: 'This policy is being updated. Please contact the hub for details.' }],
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
  upi_verify_hold_minutes: 1440,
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
