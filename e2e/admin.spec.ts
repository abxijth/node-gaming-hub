import { expect, test, type Page } from '@playwright/test';
import { TEST_PASSWORD, installBackendMocks } from './mock-backend';

async function signIn(page: Page, email: string, password = TEST_PASSWORD) {
  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('admin console smoke', () => {
  test.beforeEach(async ({ page }) => {
    await installBackendMocks(page);
  });

  test('unauthenticated visitors are redirected to the staff sign in page', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
  });

  test('wrong credentials show a friendly error and stay on the login page', async ({ page }) => {
    await signIn(page, 'owner@test.local', 'wrong-password');
    await expect(page.getByRole('alert')).toContainText('Incorrect email or password.');
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test('owner signs in, sees operations data, runs maintenance and opens bookings', async ({ page }) => {
    await signIn(page, 'owner@test.local');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(nav.getByRole('link', { name: 'Bookings' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Pricing & offers' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Staff' })).toBeVisible();
    await expect(page.getByText('Hub Owner').first()).toBeVisible();

    await expect(page.getByText('Sessions today')).toBeVisible();
    await expect(page.getByText('Payments to verify').first()).toBeVisible();
    await expect(page.getByText('Active memberships')).toBeVisible();
    await expect(page.getByText('NGH-DEMO01').first()).toBeVisible();
    await expect(page.getByText('Asha Rao').first()).toBeVisible();
    await expect(page.getByText('Ravi Kumar').first()).toBeVisible();

    await page.getByRole('button', { name: 'Run expiry check' }).click();
    await expect(page.getByText(/Maintenance complete/)).toBeVisible();

    await nav.getByRole('link', { name: 'Bookings' }).click();
    await expect(page).toHaveURL(/\/admin\/bookings$/);
    await expect(page.getByRole('heading', { name: 'Bookings' })).toBeVisible();
    await expect(page.getByText('NGH-DEMO01').first()).toBeVisible();
    await expect(page.getByText('9876543210').first()).toBeVisible();

    await page.goto('/admin/pricing');
    await expect(page.getByRole('heading', { name: 'Pricing & offers' })).toBeVisible();
    await expect(page.getByText('1 hour').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Offers & discounts' }).click();
    await expect(page.getByText('Happy Hours').first()).toBeVisible();
    await expect(page.getByText('Squad of 8+').first()).toBeVisible();
  });

  test('staff can use operations but owner-only sections are hidden and blocked', async ({ page }) => {
    await signIn(page, 'staff@test.local');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(nav.getByRole('link', { name: 'Bookings' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Memberships' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Payments' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Staff' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Pricing & offers' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Zones & resources' })).toHaveCount(0);
    await expect(page.getByText('Desk Staff').first()).toBeVisible();

    await page.goto('/admin/pricing');
    await expect(page.getByRole('heading', { name: 'Owner access required' })).toBeVisible();
    await page.goto('/admin/staff');
    await expect(page.getByRole('heading', { name: 'Owner access required' })).toBeVisible();
  });
});
