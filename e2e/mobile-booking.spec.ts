import { expect, test } from '@playwright/test';
import { DURATION_IDS, TEST_PASSWORD, ZONE_IDS, installBackendMocks, type MockState } from './mock-backend';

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
    await expect(page.getByRole('heading', { level: 1 })).toContainText('PlayStation & sim racing');

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

    const menu = page.getByRole('button', { name: 'Open menu' });
    await menu.click();
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    await expect(mobileNav).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(mobileNav).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.click();
    await mobileNav.getByRole('link', { name: 'Book a slot' }).click();
    await expect(page).toHaveURL(/\/booking\?zone=console-lounge$/);
    await expect(page.getByRole('heading', { name: 'Book a session' })).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    await menu.click();
    await mobileNav.getByRole('link', { name: 'Check booking status' }).click();
    await expect(mobileNav).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Find your booking' })).toBeVisible();
  });

  test('guest books a PlayStation slot with a server-priced quote', async ({ page }) => {
    await page.goto('/booking');
    await expect(page.getByRole('heading', { name: 'Book a session' })).toBeVisible();

    // Two players share one PlayStation setup.
    await page.getByRole('button', { name: /PlayStation/ }).first().click();
    await page.getByRole('button', { name: 'More players' }).click();
    await expect(page.getByText('2 players', { exact: true })).toBeVisible();

    const slot = page.getByRole('button', { name: '6:00 PM' });
    await expect(slot).toBeEnabled();
    await slot.click();

    await expect(page.getByRole('heading', { name: 'Your details & payment' })).toBeVisible();
    await expect(page.getByText('₹360', { exact: true }).first()).toBeVisible();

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
    await expect(page.getByRole('heading', { name: 'Booking request received' })).toBeVisible();
    await expect(page.getByText('NGH-E2E123').first()).toBeVisible();
    await expect(page.getByText('PlayStation · 1 hr')).toBeVisible();
    await expect(page.getByText('2 players', { exact: true })).toBeVisible();
    await expect(page.getByText('PlayStation 1')).toBeVisible();
    await expect(page.getByText('Pay at the venue')).toBeVisible();
    await expect(page.getByText('₹360', { exact: true }).first()).toBeVisible();

    // The request body carries the chosen slot, Turnstile token and idempotency key.
    expect(state.bookingRequests).toHaveLength(1);
    const request = state.bookingRequests[0];
    expect(request.zone_id).toBe(ZONE_IDS.console);
    expect(request.duration_id).toBe(DURATION_IDS.console60);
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

    const customerPage = page.url();
    await page.goto('/admin/login');
    await page.getByLabel('Email', { exact: true }).fill('staff@test.local');
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const confirmation = page.getByRole('region', { name: 'Needs attention' })
      .getByRole('listitem').filter({ hasText: 'Asha Rao' });
    await confirmation.getByRole('button', { name: 'Review' }).click();
    const details = page.getByRole('dialog', { name: /Booking NGH-E2E123/ });
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, body: 'WhatsApp test destination' }));
    const [messageTab] = await Promise.all([
      page.waitForEvent('popup'),
      details.getByRole('button', { name: 'Confirm & open WhatsApp' }).click(),
    ]);
    await expect(details.getByText('Confirmed', { exact: true })).toBeVisible();
    await expect.poll(() => messageTab.url()).toContain('https://wa.me/919876543210?text=');
    const message = new URL(messageTab.url()).searchParams.get('text');
    expect(message).toContain('booking is confirmed');
    expect(message).toContain('NGH-E2E123');
    expect(message).toContain('Pay at the venue on arrival.');
    await messageTab.close();

    await page.goto(customerPage);
    await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
  });

  test('UPI booking submits a UTR for manual verification and never auto-verifies', async ({ page }) => {
    await page.goto('/booking');
    // Use a future session: UTR submission for an already-started slot must not extend its hold.
    await page.getByRole('heading', { name: 'Pick a date & start time' })
      .locator('..').locator('..').locator('button[aria-label]').nth(2).click();
    await chooseSlotAndDetails(page);

    await page.getByRole('radio', { name: /Pay via UPI/ }).check();
    const submit = page.getByRole('button', { name: 'Reserve my slot' });
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page).toHaveURL(/\/booking\/success\?ref=NGH-E2E123$/);
    expect(state.bookingRequests[0].payment_method).toBe('upi');
    await expect(page.getByText('Pay ₹150 via UPI')).toBeVisible();
    await expect(page.getByText('nodegaminghub@upi')).toBeVisible();
    await expect(page.getByText('₹150', { exact: true }).first()).toBeVisible();
    const intent = page.getByRole('link', { name: 'Open UPI app' });
    const href = await intent.getAttribute('href');
    expect(href).toMatch(/^upi:\/\/pay\?/);
    expect(Object.fromEntries(new URLSearchParams(href!.split('?')[1]))).toMatchObject({
      pa: 'nodegaminghub@upi', am: '150.00', cu: 'INR', tn: 'NGH-E2E123',
    });
    await expect(page.getByRole('img', { name: /Scan UPI QR to pay/ }).locator('svg')).toBeVisible();
    await expect(page.getByText(/never verified automatically/i)).toBeVisible();

    const originalExpiry = Date.parse(state.createdBooking!.expires_at!);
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
    expect(Date.parse(state.createdBooking!.expires_at!)).toBeGreaterThan(originalExpiry);
    await expect(page.getByRole('link', { name: 'Open UPI app' })).toHaveCount(0);

    const customerPage = page.url();
    await page.goto('/admin/login');
    await page.getByLabel('Email', { exact: true }).fill('owner@test.local');
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const payment = page.getByRole('listitem').filter({ hasText: 'UTR123456789' });
    await payment.getByRole('link', { name: 'Review', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Verify payment' });
    await review.getByRole('checkbox').click();
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, body: 'WhatsApp test destination' }));
    const [messageTab] = await Promise.all([
      page.waitForEvent('popup'),
      review.getByRole('button', { name: 'Verify payment', exact: true }).click(),
    ]);
    await expect(review).toBeHidden();
    await expect.poll(() => messageTab.url()).toContain('https://wa.me/919876543210?text=');
    const verifiedMessage = new URL(messageTab.url()).searchParams.get('text');
    expect(verifiedMessage).toContain('NGH-E2E123');
    expect(verifiedMessage).toContain('booking is confirmed');
    expect(verifiedMessage).not.toContain('payment has not been verified');
    await messageTab.close();
    await page.goto(customerPage);
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
  });

  test('staff confirming an unpaid UPI booking opens a message that does not claim payment is verified', async ({ page }) => {
    await page.goto('/booking');
    await page.getByRole('heading', { name: 'Pick a date & start time' })
      .locator('..').locator('..').locator('button[aria-label]').nth(2).click();
    await chooseSlotAndDetails(page);
    await page.getByRole('radio', { name: /Pay via UPI/ }).check();
    await page.getByRole('button', { name: 'Reserve my slot' }).click();
    await expect(page).toHaveURL(/\/booking\/success\?ref=NGH-E2E123/);

    await page.goto('/admin/login');
    await page.getByLabel('Email', { exact: true }).fill('staff@test.local');
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('region', { name: 'Needs attention' })
      .getByRole('listitem').filter({ hasText: 'Asha Rao' }).getByRole('button', { name: 'Review' }).click();
    const details = page.getByRole('dialog', { name: /Booking NGH-E2E123/ });
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ status: 200, body: 'WhatsApp test destination' }));
    const [messageTab] = await Promise.all([
      page.waitForEvent('popup'),
      details.getByRole('button', { name: 'Confirm & open WhatsApp' }).click(),
    ]);
    await expect(details.getByText('Confirmed', { exact: true })).toBeVisible();
    await expect.poll(() => messageTab.url()).toContain('https://wa.me/919876543210?text=');
    expect(new URL(messageTab.url()).searchParams.get('text')).toContain('UPI payment has not been verified');
    await messageTab.close();
  });

  test('a failed confirmation closes the prepared tab without opening a WhatsApp message', async ({ page }) => {
    await page.goto('/booking');
    await page.getByRole('heading', { name: 'Pick a date & start time' })
      .locator('..').locator('..').locator('button[aria-label]').nth(2).click();
    await chooseSlotAndDetails(page);
    await page.getByRole('button', { name: 'Reserve my slot' }).click();
    await expect(page).toHaveURL(/\/booking\/success\?ref=NGH-E2E123/);

    await page.goto('/admin/login');
    await page.getByLabel('Email', { exact: true }).fill('staff@test.local');
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('region', { name: 'Needs attention' })
      .getByRole('listitem').filter({ hasText: 'Asha Rao' }).getByRole('button', { name: 'Review' }).click();
    const details = page.getByRole('dialog', { name: /Booking NGH-E2E123/ });
    await page.route('**/rest/v1/rpc/admin_update_booking_status', (route) => route.fulfill({
      status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'INVALID_TRANSITION' }),
    }));
    const [messageTab] = await Promise.all([
      page.waitForEvent('popup'),
      details.getByRole('button', { name: 'Confirm & open WhatsApp' }).click(),
    ]);
    await expect(details.getByRole('alert')).toContainText('That status change is not allowed.');
    await expect.poll(() => messageTab.isClosed()).toBe(true);
    await expect(details.getByText('Pending', { exact: true }).first()).toBeVisible();
  });

  test('only pay at venue is offered before the owner configures a UPI ID', async ({ page }) => {
    await installBackendMocks(page, { upiId: '' });
    await page.goto('/booking');
    await chooseSlotAndDetails(page);
    await expect(page.getByRole('radio', { name: /Pay via UPI/ })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /Pay at venue/ })).toBeChecked();
  });

  test('a lapsed UPI hold no longer offers a payment link or QR', async ({ page }) => {
    await page.goto('/booking');
    await page.getByRole('heading', { name: 'Pick a date & start time' })
      .locator('..').locator('..').locator('button[aria-label]').nth(2).click();
    await chooseSlotAndDetails(page);
    await page.getByRole('radio', { name: /Pay via UPI/ }).check();
    await page.getByRole('button', { name: 'Reserve my slot' }).click();
    await expect(page.getByRole('link', { name: 'Open UPI app' })).toBeVisible();
    state.createdBooking!.expires_at = new Date(Date.now() - 1000).toISOString();
    await page.getByRole('button', { name: 'Refresh status' }).click();
    await expect(page.getByRole('link', { name: 'Open UPI app' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Submit payment reference' })).toHaveCount(0);
    await expect(page.getByText(/The slot has been released/)).toBeVisible();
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
    await expect(page.getByRole('heading', { name: 'Book a session' })).toBeVisible();
    await expect(page.getByText('Select an available start time above to continue.')).toBeVisible();
    await expect(page).toHaveURL(/\/booking\?zone=console-lounge$/);
    expect(state.bookingRequests).toHaveLength(1);
  });
});
