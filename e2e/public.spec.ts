import { expect, test } from '@playwright/test';
import { PLAN_IDS, installBackendMocks, type MockState } from './mock-backend';

test.describe('public website smoke', () => {
  let state: MockState;

  test.beforeEach(async ({ page }) => {
    state = await installBackendMocks(page);
  });

  test('home page describes the venue and the brand is the home link', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('heading', { level: 1 });
    await expect(hero).toContainText('PlayStation & sim racing');
    await expect(page.getByText(/three PlayStation setups and one sim racing rig/)).toBeVisible();
    const logo = page.getByRole('link', { name: 'Node Gaming Hub home' });
    await expect(logo).toHaveAttribute('href', '/');
    await expect(logo).toHaveText('');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link')).toHaveText(['Setups', 'Games', 'Memberships', 'Showcase', 'Contact', 'Check booking status']);

    const bookingLinks = page.locator('a[href="/booking"]');
    expect(await bookingLinks.count()).toBeGreaterThan(0);
    await expect(bookingLinks.first()).toBeVisible();
    await nav.getByRole('link', { name: 'Check booking status' }).click();
    await expect(page.getByRole('heading', { name: 'Find your booking' })).toBeVisible();
    await expect(page.getByLabel('Booking reference')).toBeVisible();
    await expect(page.getByLabel('Mobile number')).toBeVisible();
  });

  test('venue photos replace the lounge, setup and contact placeholders', async ({ page }) => {
    await page.goto('/');
    const venue = page.getByRole('region', { name: 'Inside Node Gaming Hub' });
    await expect(venue.getByRole('figure')).toHaveCount(3);
    for (const name of ['A wide look at the lounge', 'PlayStation area', 'Sim racing rig']) {
      const image = venue.getByRole('img', { name });
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(image).toHaveCSS('object-fit', 'contain');
      const box = await image.boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
    }
    await expect(venue.getByText('Photo placeholder')).toHaveCount(0);

    await page.goto('/zones');
    for (const name of ['PlayStation walkthrough', 'Sim racing walkthrough']) {
      const image = page.getByRole('button', { name }).locator('img');
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(image).toHaveCSS('object-fit', 'contain');
      const box = await image.boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
    }
    await expect(page.getByText('Photo placeholder')).toHaveCount(0);

    await page.goto('/contact');
    const entrance = page.getByRole('img', { name: 'What to look for when you arrive' });
    await entrance.scrollIntoViewIfNeeded();
    await expect.poll(() => entrance.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(entrance).toHaveCSS('object-fit', 'contain');
    const entranceBox = await entrance.boundingBox();
    expect(entranceBox!.width / entranceBox!.height).toBeCloseTo(16 / 9, 1);
    await expect(page.getByText('Photo placeholder')).toHaveCount(0);
  });

  test('contact methods stack cleanly into mobile rows with colourful icons', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/contact');
    const main = page.locator('#main');
    const links = [
      main.getByRole('link', { name: /Call us/ }),
      main.getByRole('link', { name: /WhatsApp/ }),
      main.getByRole('link', { name: /Email us/ }),
      main.getByRole('link', { name: /Instagram/ }),
    ];
    const boxes = [];
    for (const link of links) {
      await expect(link).toBeVisible();
      const icon = link.locator('span[aria-hidden="true"]').first();
      expect(await icon.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain('linear-gradient');
      boxes.push((await link.boundingBox())!);
    }
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y + boxes[i - 1].height);
    }
    for (const box of boxes) {
      expect(Math.abs(box.x - boxes[0].x)).toBeLessThan(1);
      expect(Math.abs(box.width - boxes[0].width)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('zones page lists equipment and deep-links into booking', async ({ page }) => {
    await page.goto('/zones');
    await expect(page.getByRole('heading', { name: 'Our setups' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'PlayStation' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sim racing' })).toBeVisible();
    await expect(page.getByText('3 setups', { exact: true })).toBeVisible();
    await expect(page.getByText('1 setup', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: /Book Sim racing/ }).click();
    await expect(page).toHaveURL(/\/booking\?zone=sim-racing$/);
    await expect(page.getByRole('heading', { name: 'Book a session' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sim racing/ }).first()).toHaveAttribute('aria-pressed', 'true');
  });

  test('membership page shows plans and accepts an enquiry', async ({ page }) => {
    await page.goto('/membership');
    await expect(page.getByRole('heading', { name: 'Memberships', exact: true })).toBeVisible();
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

  test('removed pages are unavailable and Contact owns venue details', async ({ page }) => {
    for (const route of ['/events', '/gallery', '/admin/events', '/admin/gallery']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: /page not found/i })).toBeVisible();
    }

    await page.goto('/contact');
    await expect(page.getByRole('heading', { name: 'Contact', exact: true })).toBeVisible();
    const contactMain = page.locator('#main');
    await expect(contactMain.getByText('42 MG Road, Bengaluru')).toBeVisible();
    await expect(contactMain.getByRole('link', { name: /Call us.*\+91 98765 43210/ })).toHaveAttribute('href', 'tel:+919876543210');
    await expect(contactMain.getByRole('link', { name: /WhatsApp.*Chat with us/ })).toHaveAttribute('href', 'https://wa.me/919876543210');
    await expect(contactMain.getByRole('link', { name: /Email us.*hello@nodegaminghub\.example/ })).toHaveAttribute('href', 'mailto:hello@nodegaminghub.example');
    await expect(contactMain.getByRole('link', { name: /Instagram.*Follow us/ })).toHaveAttribute('href', 'https://www.instagram.com/nodegaminghub');
    await expect(contactMain.getByRole('link', { name: 'Get directions' })).toBeVisible();
    await expect(contactMain.getByText('Mon – Fri')).toBeVisible();
    await expect(page.getByRole('contentinfo').getByText('42 MG Road, Bengaluru')).toHaveCount(0);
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
