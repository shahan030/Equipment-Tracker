import { expect, test } from '@playwright/test';
import { addEquipment, expectLive, login, newUser, register, unique } from './helpers';

test.describe('auth', () => {
  test('guests are sent to sign in; registering lands on the dashboard', async ({ page }) => {
    await page.goto('/equipment');
    await expect(page).toHaveURL(/\/auth\/login\?returnUrl=%2Fequipment/);

    const user = newUser('Ada Lovelace');
    await register(page, user);
    await expect(page.getByText(user.name)).toBeVisible();

    // Logout ends the session on the server too: the old token stops working.
    const token = await page.evaluate(() => JSON.parse(localStorage.getItem('et_session')!).token);
    const authed = { headers: { Authorization: `Bearer ${token}` } };
    expect((await page.request.get('/api/auth/me', authed)).status()).toBe(200);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect.poll(async () => (await page.request.get('/api/auth/me', authed)).status()).toBe(401);

    // Protected pages are closed again, and signing back in works.
    await page.goto('/equipment/new');
    await expect(page).toHaveURL(/\/auth\/login\?returnUrl=%2Fequipment%2Fnew/);
    await login(page, user);
  });

  test('wrong password shows the server error', async ({ page }) => {
    const user = newUser('Grace Hopper');
    await register(page, user);
    await page.getByRole('button', { name: 'Log out' }).click();

    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Incorrect email or password');
  });
});

test.describe('CRUD flow (API-03 … API-07)', () => {
  test('add, view, edit, change status and delete equipment', async ({ page }) => {
    await register(page, newUser('Crud Tester'));
    const name = unique('Forklift');

    // POST
    await addEquipment(page, { name, type: 'Vehicle', status: 'Available' });
    await expect(page.getByText(`"${name}" added`)).toBeVisible();

    // GET (list)
    await page.getByRole('link', { name: 'Back to dashboard' }).click();
    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toBeVisible();
    await expect(row.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('Available');

    // PATCH (status from the list)
    await row.getByRole('combobox', { name: `Status of ${name}` }).selectOption('In Use');
    await expect(page.getByText(`"${name}" is now In Use`)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('In Use'); // persisted

    // GET (details) + PUT
    await page.getByRole('link', { name: `View ${name}` }).click();
    await page.getByRole('link', { name: 'Edit' }).click();
    const renamed = `${name} (serviced)`;
    await page.getByLabel('Name').fill(renamed);
    await page.getByLabel('Maintenance', { exact: true }).check();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible();
    await expect(page.getByLabel('Change status')).toHaveValue('Maintenance');

    // DELETE (with confirmation)
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(page.getByText(`"${renamed}" deleted`)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('client-side validation messages', async ({ page }) => {
    await register(page, newUser('Form Tester'));
    await page.goto('/equipment/new');
    await page.getByRole('button', { name: 'Add equipment' }).click();
    await expect(page.getByText('Name is required')).toBeVisible();
    await expect(page.getByText('Type is required')).toBeVisible();
  });

  test('search and status filters', async ({ page }) => {
    await register(page, newUser('Filter Tester'));
    const tag = unique('Cam');
    await addEquipment(page, { name: `${tag} A`, type: 'Camera', status: 'Available' });
    await addEquipment(page, { name: `${tag} B`, type: 'Camera', status: 'Maintenance' });

    await page.goto('/equipment');
    await page.getByLabel('Search equipment').fill(tag);
    await expect(page.getByRole('row', { name: new RegExp(tag) })).toHaveCount(2);
    await page.getByLabel('Filter by status').selectOption('Maintenance');
    await expect(page).toHaveURL(/status=Maintenance/);
    await expect(page.getByRole('row', { name: new RegExp(tag) })).toHaveCount(1);
  });
});

test.describe('loading and error states (API-08, API-09)', () => {
  test('shows a spinner while loading and a retryable error when the API fails', async ({ page }) => {
    await register(page, newUser('Error Tester'));

    let failNext = true;
    await page.route('**/api/equipment', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await new Promise((r) => setTimeout(r, 800)); // slow enough to see the spinner
      if (failNext) {
        failNext = false;
        return route.fulfill({ status: 500, json: { success: false, message: 'Internal server error' } });
      }
      return route.continue();
    });

    await page.reload();
    await expect(page.getByText('Loading equipment…')).toBeVisible();
    await expect(page.getByText("Couldn't load equipment")).toBeVisible();
    await expect(page.getByText('The server ran into a problem. Please try again.')).toBeVisible();

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText("Couldn't load equipment")).toHaveCount(0);
  });

  test('server-side validation errors appear on the form field', async ({ page }) => {
    await register(page, newUser('Server Validation'));
    await page.route('**/api/equipment', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 400,
            json: {
              success: false,
              message: 'Validation failed',
              errors: [{ field: 'name', message: 'Name is already used by another item' }],
            },
          })
        : route.continue(),
    );
    await page.goto('/equipment/new');
    await page.getByLabel('Name').fill('Duplicate');
    await page.getByLabel('Type').fill('Thing');
    await page.getByRole('button', { name: 'Add equipment' }).click();
    await expect(page.locator('#name-error')).toHaveText('Name is already used by another item');
  });
});

test.describe('real-time sync', () => {
  test("another user's status change appears instantly, without a refresh", async ({ browser }) => {
    const alice = await (await browser.newContext()).newPage();
    const bob = await (await browser.newContext()).newPage();
    await register(alice, newUser('Alice Admin'));
    await register(bob, newUser('Bob Builder'));

    const name = unique('Drill');
    await addEquipment(alice, { name, type: 'Power Tool', status: 'Available' });
    await alice.goto('/equipment');
    await expectLive(alice);
    await bob.goto('/equipment');
    await expectLive(bob);

    const bobRow = bob.getByRole('row', { name: new RegExp(name) });
    await bobRow.getByRole('combobox', { name: `Status of ${name}` }).selectOption('Maintenance');

    // Alice's page updates by itself: the row, the summary counts and a toast.
    await expect(alice.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('Maintenance');
    await expect(alice.getByText(`Bob Builder set "${name}" to Maintenance`)).toBeVisible();

    // A brand-new item from Bob appears on Alice's dashboard live.
    const second = unique('Ladder');
    await addEquipment(bob, { name: second, type: 'Access', status: 'In Use' });
    await expect(alice.getByRole('row', { name: new RegExp(second) })).toBeVisible();

    // And a delete disappears live too.
    await bob.goto('/equipment');
    await bob.getByRole('button', { name: `Delete ${second}` }).click();
    await bob.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(alice.getByRole('row', { name: new RegExp(second) })).toHaveCount(0);
  });

  test('two tabs of the same user stay in sync', async ({ context }) => {
    const tab1 = await context.newPage();
    await register(tab1, newUser('Tab User'));
    const name = unique('Projector');
    await addEquipment(tab1, { name, type: 'AV' });

    const tab2 = await context.newPage(); // same context = same session (localStorage)
    await tab2.goto(`/equipment`);
    await tab1.goto('/equipment');
    await expectLive(tab1);
    await expectLive(tab2);

    await tab2.getByRole('combobox', { name: `Status of ${name}` }).selectOption('In Use');
    await expect(tab1.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('In Use');
    await expect(tab1.getByText(`You (another tab) set "${name}" to In Use`)).toBeVisible();

    // Signing out in one tab signs out every tab.
    await tab2.getByRole('button', { name: 'Log out' }).click();
    await expect(tab1).toHaveURL(/\/auth\/login/);
  });
});
