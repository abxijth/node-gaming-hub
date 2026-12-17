import { expect, test } from '@playwright/test';
import { DURATION_IDS, ZONE_IDS, installBackendMocks, type MockState } from './mock-backend';

async function chooseSlotAndDetails(
  page: import('@playwright/test').Page,
  options: { name?: string; phone?: string } = {},
) {
  await expect(page.getByRole('heading', { name: 'Choose zone & session' })).toBeVisible();
  await expect(page.getByText('Session length', { exact: true })).toBeVisible();

  const slot = page.getByRole('button', { name: '6:00 PM' });
  await expect(slot).toBeEnabled();
  await slot.click();

  await expect(page.getByRole('heading', { name: 'Your details & payment' })).toBeVisible();
  await page.locator('#bk-name').fill(options.name ?? 'Asha Rao');
  await page.locator('#bk-phone').fill(options.phone ?? '9876543210');
}

test.describe('mobile booking journey', () => {
  let state: MockState;

  test.beforeEach(async ({ page }) => {
    state = await installBackendMocks(page);
  });

  test('mobile menu navigates to booking and home renders responsively', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Enter the');
    await expect(page.getByText('PC Arena').first()).toBeVisible();

    await page.getByRole('button', { name: 'Open menu' }).click();
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole('link', { name: 'Book a slot' }).click();
    await expect(page).toHaveURL(/\/booking\?zone=pc-arena$/);
    await expect(page.getByRole('heading', { name: 'Lock in your session' })).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
  });

  test('guest books a PC slot with server-priced quote and lands on the success page', async ({ page }) => {
    await page.goto('/booking');
    await expect(page.getByRole('heading', { name: 'Lock in your session' })).toBeVisible();

    // Pick PC Arena explicitly, bump the squad to 2 players, keep the 1-hour session.
    await page.getByRole('button', { name: /PC Arena/ }).first().click();
    await page.getByRole('button', { name: 'More players' }).click();
    await expect(page.getByText('2 players', { exact: true })).toBeVisible();

    const slot = page.getByRole('button', { name: '6:00 PM' });
    await expect(slot).toBeEnabled();
    await slot.click();

    await expect(page.getByRole('heading', { name: 'Your details & payment' })).toBeVisible();
    await expect(page.getByText('₹200').first()).toBeVisible();

    // Client-side validation blocks empty submissions.
    const submit = page.getByRole('button', { name: 'Reserve my slot' });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByText('Please enter your name')).toBeVisible();
    await expect(page.getByText('Enter a valid 10-digit mobile number')).toBeVisible();

    await page.locator('#bk-name').fill('Asha Rao');
    await page.locator('#bk-phone').fill('9876543210');
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page).toHaveURL(/\/booking\/success\?ref=NGH-E2E123$/);
    await expect(page.getByRole('heading', { name: /booked in/i })).toBeVisible();
    await expect(page.getByText('NGH-E2E123').first()).toBeVisible();
    await expect(page.getByText('PC Arena · 1 hr')).toBeVisible();
    await expect(page.getByText('2 players', { exact: true })).toBeVisible();
    await expect(page.getByText('PC Rig 01')).toBeVisible();
    await expect(page.getByText('PC Rig 02')).toBeVisible();
    await expect(page.getByText('Pay at the venue')).toBeVisible();
    await expect(page.getByText('₹200').first()).toBeVisible();

    // The request body carries the chosen slot, Turnstile token and idempotency key.
    expect(state.bookingRequests).toHaveLength(1);
    const request = state.bookingRequests[0];
    expect(request.zone_id).toBe(ZONE_IDS.pc);
    expect(request.duration_id).toBe(DURATION_IDS.pc60);
    expect(request.players).toBe(2);
    expect(request.payment_method).toBe('pay_at_venue');
    expect(request.turnstile_token).toBe('dev-bypass-token');
    expect(request.idempotency_key).toMatch(/^bk_/);
    expect(request.name).toBe('Asha Rao');
    expect(request.phone).toBe('9876543210');

    const availabilityRequest = state.apiRequests.find((item) => item.path === '/api/availability');
    expect(availabilityRequest?.body?.date).toBeTruthy();
    const expectedStart = new Date(`${String(availabilityRequest?.body?.date)}T18:00:00+05:30`).toISOString();
    expect(new Date(request.starts_at).toISOString()).toBe(expectedStart);
  });

  test('UPI booking submits a UTR for manual verification and never auto-verifies', async ({ page }) => {
    await page.goto('/booking');
    await chooseSlotAndDetails(page);

    await page.getByRole('radio', { name: /Pay via UPI/ }).check();
    const submit = page.getByRole('button', { name: 'Reserve my slot' });
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page).toHaveURL(/\/booking\/success\?ref=NGH-E2E123$/);
    await expect(page.getByText('Pay ₹100 via UPI')).toBeVisible();
    await expect(page.getByText('nodegaminghub@upi')).toBeVisible();
    await expect(page.getByText('₹100').first()).toBeVisible();
    await expect(page.getByText(/never verified automatically/i)).toBeVisible();

    await page.locator('#upi-ref').fill('UTR123456789');
    const upiSubmit = page.getByRole('button', { name: 'Submit payment reference' });
    await expect(upiSubmit).toBeEnabled();
    await upiSubmit.click();

    await expect(page.getByText(/awaiting manual verification/i).first()).toBeVisible();
    const upiRequest = state.apiRequests.find((item) => item.path === '/api/payments/upi-reference');
    expect(upiRequest?.body).toMatchObject({
      reference: 'NGH-E2E123',
      phone: '9876543210',
      upi_reference: 'UTR123456789',
      turnstile_token: 'dev-bypass-token',
    });
    expect(state.createdBooking?.payment_status).toBe('pending_verification');
    // Manual verification means the booking is not marked paid by submitting a UTR.
    expect(state.createdBooking?.amount_paid_paise).toBe(0);
  });

  test('traceable API failure keeps the customer on the booking form with a clear error', async ({ page }) => {
    state = await installBackendMocks(page, {
      bookingFailure: {
        status: 409,
        code: 'SLOT_UNAVAILABLE',
        message: 'That time slot is no longer available. Please pick another time.',
      },
    });
    await page.goto('/booking');
    await chooseSlotAndDetails(page);
    await page.getByRole('button', { name: 'Reserve my slot' }).click();

    // A taken slot clears the chosen time so the customer picks a fresh one, and
    // surfaces a clear error instead of navigating to the success page.
    await expect(page.getByText(/That slot was just taken/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lock in your session' })).toBeVisible();
    await expect(page.getByText('Select an available start time above to continue.')).toBeVisible();
    await expect(page).toHaveURL(/\/booking\?zone=pc-arena$/);
    expect(state.bookingRequests).toHaveLength(1);
  });
});
