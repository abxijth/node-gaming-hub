import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAQ,
  DEFAULT_FOOTER,
  DEFAULT_HERO,
  DEFAULT_HOME,
  DEFAULT_LEGAL,
  getFaq,
  getFooter,
  getHero,
  getHomeContent,
  getLegal,
  getSettingNumber,
  getSettingString,
  settingsMapFromRows,
} from './content';

describe('website content parsers', () => {
  it('falls back to defaults for missing content', () => {
    expect(getHero({})).toEqual(DEFAULT_HERO);
    expect(getHomeContent({})).toEqual(DEFAULT_HOME);
    expect(getFaq({})).toEqual(DEFAULT_FAQ);
    expect(getFooter({})).toEqual(DEFAULT_FOOTER);
    expect(getLegal({}, 'privacy_policy')).toEqual(DEFAULT_LEGAL);
  });

  it('applies valid overrides and filters malformed arrays', () => {
    const hero = getHero({ hero: { eyebrow: 'Custom', highlights: ['PC', 123, 'VR'] } });
    expect(hero.eyebrow).toBe('Custom');
    expect(hero.title_line1).toBe(DEFAULT_HERO.title_line1);
    expect(hero.highlights).toEqual(['PC', 'VR']);
    expect(getHero({ hero: { highlights: [] } }).highlights).toEqual(DEFAULT_HERO.highlights);

    const home = getHomeContent({
      home: {
        zones_title: 'Our zones',
        how_steps: [
          { title: 'One', body: 'First step' },
          { title: 'Missing body' },
          'junk',
        ],
      },
    });
    expect(home.zones_title).toBe('Our zones');
    expect(home.how_steps).toEqual([{ title: 'One', body: 'First step' }]);

    const faq = getFaq({ faq: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: '' }] });
    expect(faq).toEqual([{ question: 'Q1', answer: 'A1' }]);

    const legal = getLegal(
      { booking_terms: { updated_on: '2026-06-01', sections: [{ heading: 'H', body: 'B' }, { heading: '', body: '' }] } },
      'booking_terms',
    );
    expect(legal).toEqual({ updated_on: '2026-06-01', sections: [{ heading: 'H', body: 'B' }] });

    expect(getFooter({ footer: { note: 'Custom note' } })).toEqual({ note: 'Custom note' });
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
