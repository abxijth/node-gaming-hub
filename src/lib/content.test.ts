import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAQ,
  DEFAULT_LEGAL,
  getFaq,
  getLegal,
  getSettingNumber,
  getSettingString,
  settingsMapFromRows,
} from './content';

describe('website content parsers', () => {
  it('falls back to defaults for missing content', () => {
    expect(getFaq({})).toEqual(DEFAULT_FAQ);
    expect(getLegal({}, 'privacy_policy')).toEqual(DEFAULT_LEGAL);
  });

  it('applies valid overrides and filters malformed arrays', () => {
    const faq = getFaq({ faq: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: '' }] });
    expect(faq).toEqual([{ question: 'Q1', answer: 'A1' }]);

    const legal = getLegal(
      { booking_terms: { updated_on: '2026-06-01', sections: [{ heading: 'H', body: 'B' }, { heading: '', body: '' }] } },
      'booking_terms',
    );
    expect(legal).toEqual({ updated_on: '2026-06-01', sections: [{ heading: 'H', body: 'B' }] });
  });

  it('reads settings with safe fallbacks and coercion', () => {
    const settings = settingsMapFromRows([
      { key: 'business_name', value: 'Hub' },
      { key: 'hold_minutes', value: 45 },
      { key: 'slot_interval_minutes', value: '60' },
      { key: 'phone', value: null },
    ]);
    expect(settings).toEqual({
      business_name: 'Hub',
      hold_minutes: 45,
      slot_interval_minutes: '60',
      phone: null,
    });
    expect(getSettingString(settings, 'business_name')).toBe('Hub');
    expect(getSettingString(settings, 'hold_minutes')).toBe('45');
    expect(getSettingString(settings, 'phone', 'none')).toBe('none');
    expect(getSettingString(settings, 'missing', 'fallback')).toBe('fallback');
    expect(getSettingNumber(settings, 'hold_minutes', 30)).toBe(45);
    expect(getSettingNumber(settings, 'slot_interval_minutes', 30)).toBe(60);
    expect(getSettingNumber(settings, 'missing', 30)).toBe(30);
    expect(getSettingNumber({ n: 'not a number' }, 'n', 7)).toBe(7);
  });
});
