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
    await expect(page.getByRole('heading', { name: 'Reception', exact: true })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(nav.getByRole('link', { name: 'Sessions' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByText('Hub Owner').first()).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Stations' })).toBeVisible();
    await expect(page.getByText('Sim racing rig')).toBeVisible();
    await expect(page.getByText('In session', { exact: true })).toBeVisible();
    await expect(page.getByText('NGH-DEMO01').first()).toBeVisible();
    await expect(page.getByText('Asha Rao').first()).toBeVisible();
    await expect(page.getByText('Ravi Kumar').first()).toBeVisible();

    await page.getByRole('button', { name: 'Reception actions' }).click();
    await page.getByRole('menuitem', { name: 'Run expiry check' }).click();
    await expect(page.getByText('Expired holds and memberships checked.')).toBeVisible();

    await nav.getByRole('link', { name: 'Sessions' }).click();
    await expect(page).toHaveURL(/\/admin\/bookings$/);
    await expect(page.getByRole('heading', { name: 'Bookings' })).toBeVisible();
    await expect(page.getByText('NGH-DEMO01').first()).toBeVisible();
    await expect(page.getByText('9876543210').first()).toBeVisible();
    await page.getByRole('textbox', { name: 'Find a booking' }).fill('NGH-DEMO01');
    await expect(page.getByText('NGH-DEMO01').first()).toBeVisible();
    await expect(page.getByText('Meera Shah')).toHaveCount(0);

    await page.goto('/admin/pricing');
    await expect(page.getByRole('heading', { name: 'Rates & offers' })).toBeVisible();
    await expect(page.getByText('1 hour').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Offers & discounts' }).click();
    await expect(page.getByText('Happy Hours').first()).toBeVisible();
    await expect(page.getByText('Squad of 8+').first()).toBeVisible();
  });

  test('owner can reach every workspace screen from the grouped navigation', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, 'owner@test.local');
    const nav = page.getByRole('navigation', { name: 'Admin navigation', exact: true });
    const groups = [
      { name: 'Reception', pages: [['Reception', 'Reception']] },
      { name: 'Sessions', pages: [['Bookings', 'Bookings'], ['Calendar', 'Calendar']] },
      { name: 'Payments', pages: [['Payments', 'Payments']] },
      { name: 'People', pages: [['Memberships', 'Memberships'], ['Customers', 'Customers']] },
      { name: 'Inbox', pages: [['Inbox', 'Inbox']] },
      { name: 'Settings', pages: [
        ['Equipment', 'Equipment'], ['Rates & offers', 'Rates & offers'], ['Hours & rules', 'Hours & rules'],
        ['Website', 'Website content'], ['Staff access', 'Staff access'], ['Audit log', 'Audit log'],
      ] },
    ];
    for (const group of groups) {
      await nav.getByRole('link', { name: group.name, exact: true }).click();
      for (const [link, heading] of group.pages) {
        if (group.pages.length > 1) {
          await page.getByRole('navigation', { name: `${group.name} navigation`, exact: true })
            .getByRole('link', { name: link, exact: true }).click();
        }
        await expect(page.getByRole('heading', { name: heading, exact: true, level: 1 })).toBeVisible();
        await expect(page.getByRole('link', { name: 'New walk-in' })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
      }
    }
    await page.goto('/admin/bookings?new=1');
    await expect(page.getByRole('dialog', { name: 'New walk-in' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/bookings$/);
  });

  test('staff can use operations but owner-only sections are hidden and blocked', async ({ page }) => {
    await signIn(page, 'staff@test.local');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Reception', exact: true })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(nav.getByRole('link', { name: 'Sessions' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'People' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Payments' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
    await expect(page.getByText('Desk Staff').first()).toBeVisible();

    await page.goto('/admin/pricing');
    await expect(page.getByRole('heading', { name: 'Owner access required' })).toBeVisible();
    await page.goto('/admin/staff');
    await expect(page.getByRole('heading', { name: 'Owner access required' })).toBeVisible();
  });

  test('staff checks out a walk-in at reception and ends the session from the station board', async ({ page }) => {
    await signIn(page, 'staff@test.local');
    await page.getByRole('link', { name: 'New walk-in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Customer name').fill('Dev Patel');
    await sheet.getByRole('button', { name: 'Choose session' }).click();
    await sheet.getByRole('combobox', { name: 'Experience' }).click();
    await page.getByRole('option', { name: 'Sim racing' }).click();
    await sheet.getByRole('button', { name: 'Review payment' }).click();
    await expect(sheet.getByText('₹250', { exact: true })).toBeVisible();
    const assign = sheet.getByRole('button', { name: 'Assign & start' });
    await expect(assign).toBeDisabled();
    await sheet.getByRole('checkbox', { name: /I received/ }).click();
    await assign.click();
    await expect(sheet.getByText('Send customer to')).toBeVisible();
    await expect(sheet.getByText('Sim racing rig · SIM-01')).toBeVisible();
    await sheet.getByRole('button', { name: 'Done' }).click();
    const station = page.getByRole('listitem').filter({ hasText: 'SIM-01' });
    await expect(station.getByText('Dev Patel')).toBeVisible();
    await station.getByRole('button', { name: 'End', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'End session' }).click();
    await expect(station.getByText('Available')).toBeVisible();
  });

  test('a payment review opens from reception and moves the payment to verified collections', async ({ page }) => {
    await signIn(page, 'staff@test.local');
    await page.getByRole('link', { name: 'Review', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Verify payment', { exact: true }).first()).toBeVisible();
    const verify = dialog.getByRole('button', { name: 'Verify payment' });
    await expect(verify).toBeDisabled();
    await dialog.getByRole('checkbox').click();
    await verify.click();
    await expect(page.getByText('No payments awaiting verification')).toBeVisible();
    await page.getByRole('tab', { name: 'Today’s collections' }).click();
    await expect(page.getByText('Ravi Kumar')).toBeVisible();
  });

  test('a website contact message reaches both roles and shares its read status', async ({ page }) => {
    await page.goto('/contact');
    await page.getByLabel('Your name').fill('Preview Customer');
    await page.getByLabel('Email (optional)').fill('customer@example.test');
    await page.getByLabel('Subject (optional)').fill('Birthday booking');
    await page.getByLabel('Message', { exact: true }).fill('Can I book three stations for a birthday?');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();

    await signIn(page, 'owner@test.local');
    await page.getByRole('link', { name: 'Inbox', exact: true }).click();
    const message = page.getByRole('row').filter({ hasText: 'Birthday booking' });
    await expect(message.getByText('new', { exact: true })).toBeVisible();
    await message.getByRole('button', { name: 'View' }).click();
    const details = page.getByRole('dialog', { name: 'Birthday booking' });
    await expect(details.getByText('Can I book three stations for a birthday?')).toBeVisible();
    await details.getByRole('button', { name: 'Mark as read' }).click();
    await expect(details.getByRole('button', { name: 'Mark as read' })).toBeDisabled();
    await details.getByRole('button', { name: 'Close', exact: true }).last().click();
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();

    await signIn(page, 'staff@test.local');
    await page.getByRole('link', { name: 'Inbox', exact: true }).click();
    await expect(message.getByText('read', { exact: true })).toBeVisible();
  });
});
