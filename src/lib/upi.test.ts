import { describe, expect, it } from 'vitest';
import { buildUpiPaymentUrl } from './upi';

describe('UPI payment intent', () => {
  it('includes the exact amount, recipient and booking reference', () => {
    const url = buildUpiPaymentUrl(' owner@okbank ', 'Owner Name', 15050, 'NGH-ABCD1234');
    const params = new URLSearchParams(url.split('?')[1]);
    expect(url.startsWith('upi://pay?')).toBe(true);
    expect(Object.fromEntries(params)).toEqual({
      pa: 'owner@okbank', pn: 'Owner Name', am: '150.50', cu: 'INR', tn: 'NGH-ABCD1234',
    });
  });

  it('rejects missing recipient or invalid amount', () => {
    expect(() => buildUpiPaymentUrl('', 'Owner', 100, 'NGH-A')).toThrow();
    expect(() => buildUpiPaymentUrl('owner@bank', 'Owner', 0, 'NGH-A')).toThrow();
    expect(() => buildUpiPaymentUrl('owner@bank', 'Owner', 12.3, 'NGH-A')).toThrow();
  });
});
