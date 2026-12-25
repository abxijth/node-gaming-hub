import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareConfirmationWhatsApp } from './confirmationWhatsApp';

afterEach(() => vi.unstubAllGlobals());

describe('confirm-then-WhatsApp tab', () => {
  it('does not open a chat until the caller explicitly reports success', () => {
    const replace = vi.fn();
    const close = vi.fn();
    const tab = { opener: {} as unknown, document: { title: '', body: { textContent: '' } },
      location: { replace }, closed: false, close };
    const open = vi.fn(() => tab);
    vi.stubGlobal('window', { open });
    const pending = prepareConfirmationWhatsApp(true);
    expect(open).toHaveBeenCalledWith('about:blank', '_blank');
    expect(tab.opener).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(pending.open('https://wa.me/919876543210?text=Hi')).toBe(true);
    expect(replace).toHaveBeenCalledWith('https://wa.me/919876543210?text=Hi');
    pending.cancel();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('leaves confirmation available without a phone or when popups are blocked', () => {
    const open = vi.fn(() => null);
    vi.stubGlobal('window', { open });
    expect(prepareConfirmationWhatsApp(false).open('https://wa.me/919876543210')).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(prepareConfirmationWhatsApp(true).open('https://wa.me/919876543210')).toBe(false);
  });
});
