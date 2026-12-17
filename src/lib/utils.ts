import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPaise(paise: number, options: { compact?: boolean } = {}): string {
  const rupees = paise / 100;
  const hasFraction = paise % 100 !== 0;
  const formatter = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: hasFraction && !options.compact ? 2 : 0,
    minimumFractionDigits: hasFraction && !options.compact ? 2 : 0,
  });
  return `₹${formatter.format(rupees)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours} hr${hours > 1 ? 's' : ''}`;
  return `${hours} hr${hours > 1 ? 's' : ''} ${mins} min`;
}

export function formatHoursFromMinutes(minutes: number): string {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} hrs` : `${hours.toFixed(1)} hrs`;
}

export function formatMinutesAsHoursMinutes(minutes: number): string {
  return formatDuration(minutes);
}

export function normalisePhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function isValidIndianMobile(value: string): boolean {
  return /^[6-9][0-9]{9}$/.test(value);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return '';
  if (phone.length < 4) return phone;
  return `••••••${phone.slice(-4)}`;
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}

export function omitEmpty<T extends Record<string, unknown>>(input: T): Partial<T> {
  const output: Partial<T> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    output[key as keyof T] = value as T[keyof T];
  }
  return output;
}
