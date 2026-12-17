import { expect, test } from '@playwright/test';
import { PLAN_IDS, installBackendMocks, type MockState } from './mock-backend';

test.describe('public website smoke', () => {
  let state: MockState;

  test.beforeEach(async ({ page }) => {
    state = await installBackendMocks(page);
  });

  test('home page shows hero, zones, plans and opening hours', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('heading', { level: 1 });
    await expect(hero).toContainText('Enter the');
    await expect(hero).toContainText('Node.');
    await expect(page.getByText('PC Arena').first()).toBeVisible();
    await expect(page.getByText('Console Lounge').first()).toBeVisible();
    await expect(page.getByText('VR Zone').first()).toBeVisible();
    await expect(page.getByText('Three zones. Zero lag.')).toBeVisible();
    await expect(page.getByText('Mon – Fri').first()).toBeVisible();
    await expect(page.getByText('5:00 PM – 12:00 AM').first()).toBeVisible();

    const bookingLinks = page.locator('a[href="/booking"]');
    expect(await bookingLinks.count()).toBeGreaterThan(0);
    await expect(bookingLinks.first()).toBeVisible();
  });

  test('zones page lists equipment and deep-links into booking', async ({ page }) => {
    await page.goto('/zones');
    await expect(page.getByRole('heading', { name: 'Pick your battlefield' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'PC Arena' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Console Lounge' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'VR Zone' })).toBeVisible();
    await expect(page.getByText('PC-01')).toBeVisible();
    await expect(page.getByText('VR-02')).toBeVisible();

    await page.getByRole('link', { name: /Book PC Arena/ }).click();
    await expect(page).toHaveURL(/\/booking\?zone=pc-arena$/);
    await expect(page.getByRole('heading', { name: 'Lock in your session' })).toBeVisible();
    await expect(page.getByRole('button', { name: /PC Arena/ }).first()).toHaveAttribute('aria-pressed', 'true');
  });

  test('membership page shows plans and accepts an enquiry', async ({ page }) => {
    await page.goto('/membership');
    await expect(page.getByRole('heading', { name: 'Level up your hours' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Starter' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pro' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Elite' })).toBeVisible();
    await expect(page.getByText('₹1,000').first()).toBeVisible();
    await expect(page.getByText('₹2,000').first()).toBeVisible();
    await expect(page.getByText('₹4,000').first()).toBeVisible();
    await expect(page.getByText('20 hrs').first()).toBeVisible();
    await expect(page.getByText('50 hrs').first()).toBeVisible();

    await page.getByRole('button', { name: 'Enquire about Pro' }).click();
    await page.locator('#enq-name').fill('Asha Rao');
    await page.locator('#enq-phone').fill('9876543210');
    const send = page.getByRole('button', { name: 'Send enquiry' });
    await expect(send).toBeEnabled();
    await send.click();

    await expect(page.getByRole('heading', { name: 'Enquiry received' })).toBeVisible();
    const request = state.apiRequests.find((item) => item.path === '/api/memberships/enquiry');
    expect(request?.body).toMatchObject({
      name: 'Asha Rao',
      phone: '9876543210',
      plan_id: PLAN_IDS.pro,
      message: "I'm interested in the Pro membership.",
      turnstile_token: 'dev-bypass-token',
    });
  });

  test('events, gallery, contact and legal pages render and contact form works', async ({ page }) => {
    await page.goto('/events');
    await expect(page.getByRole('heading', { name: 'Compete, squad up, win' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Valorant Night' })).toBeVisible();
    await expect(page.getByText('Registration open')).toBeVisible();

    await page.goto('/gallery');
    await expect(page.getByRole('heading', { name: 'Inside the hub' })).toBeVisible();
    await expect(page.getByRole('button', { name: /PC Arena after dark/ })).toBeVisible();
    await page.getByRole('button', { name: /PC Arena after dark/ }).click();
    await expect(page.getByRole('dialog').getByText('PC Arena after dark').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goto('/contact');
    await expect(page.getByRole('heading', { name: 'Come say hello' })).toBeVisible();
    const contactMain = page.locator('#main');
    await expect(contactMain.getByText('42 MG Road, Bengaluru')).toBeVisible();
    await expect(contactMain.getByRole('link', { name: '+91 98765 43210' })).toBeVisible();
    await page.locator('#ct-name').fill('Ravi Kumar');
    await page.locator('#ct-phone').fill('9123456780');
    await page.locator('#ct-subject').fill('Party enquiry');
    await page.locator('#ct-message').fill('Do you host birthday parties for 10 players?');
    const send = page.getByRole('button', { name: 'Send message' });
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
    const contactRequest = state.apiRequests.find((item) => item.path === '/api/contact');
    expect(contactRequest?.body).toMatchObject({
      name: 'Ravi Kumar',
      phone: '9123456780',
      subject: 'Party enquiry',
      message: 'Do you host birthday parties for 10 players?',
      turnstile_token: 'dev-bypass-token',
    });

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
    await expect(page.getByText(/Last updated:/)).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'Booking terms' })).toBeVisible();

    await page.goto('/does-not-exist');
    await expect(page.getByRole('heading', { name: /page not found/i })).toBeVisible();
    await page.locator('#main').getByRole('link', { name: 'Book a slot' }).click();
    await expect(page).toHaveURL(/\/booking(\?zone=.*)?$/);
  });
});
