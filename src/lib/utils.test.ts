import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatHoursFromMinutes,
  formatPaise,
  getErrorMessage,
  isValidIndianMobile,
  maskPhone,
  normalisePhone,
  omitEmpty,
  slugify,
} from './utils';

describe('formatting helpers', () => {
  it('formats paise as Indian rupees', () => {
    expect(formatPaise(0)).toBe('₹0');
    expect(formatPaise(10000)).toBe('₹100');
    expect(formatPaise(12345)).toBe('₹123.45');
    expect(formatPaise(100000)).toBe('₹1,000');
    expect(formatPaise(12345, { compact: true })).toBe('₹123');
  });

  it('formats durations in minutes and hours', () => {
    expect(formatDuration(20)).toBe('20 min');
    expect(formatDuration(60)).toBe('1 hr');
    expect(formatDuration(120)).toBe('2 hrs');
    expect(formatDuration(90)).toBe('1 hr 30 min');
    expect(formatHoursFromMinutes(1200)).toBe('20 hrs');
    expect(formatHoursFromMinutes(90)).toBe('1.5 hrs');
  });

  it('normalises and validates Indian mobile numbers', () => {
    expect(normalisePhone('+91 98765 43210')).toBe('9876543210');
    expect(normalisePhone('09876543210')).toBe('9876543210');
    expect(normalisePhone('9876543210')).toBe('9876543210');
    expect(isValidIndianMobile('9876543210')).toBe(true);
    expect(isValidIndianMobile('5876543210')).toBe(false);
    expect(isValidIndianMobile('98765')).toBe(false);
    expect(maskPhone('9876543210')).toBe('••••••3210');
    expect(maskPhone(null)).toBe('');
  });

  it('slugifies titles safely', () => {
    expect(slugify('  Winter Cup 2026! ')).toBe('winter-cup-2026');
    expect(slugify('CS2 — 5v5')).toBe('cs2-5v5');
    expect(slugify('!!!')).toBe('');
  });

  it('extracts readable error messages and omits undefined keys', () => {
    expect(getErrorMessage(new Error('Boom'))).toBe('Boom');
    expect(getErrorMessage('oops')).toBe('oops');
    expect(getErrorMessage(null, 'fallback')).toBe('fallback');
    expect(omitEmpty({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null });
  });
});
