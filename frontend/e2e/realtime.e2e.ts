import { Page, WebSocketRoute, expect, test } from '@playwright/test';
import { addEquipment, expectLive, newUser, register, unique } from './helpers';

/**
 * WS-10 / WS-11: real-time synchronisation across browser tabs, and connection recovery.
 */

/** Counts GET /api/equipment requests, to prove updates arrive without a refresh/refetch. */
function countListFetches(page: Page): () => number {
  let count = 0;
  page.on('request', (r) => {
    if (r.method() === 'GET' && /\/api\/equipment$/.test(r.url())) count++;
  });
  return () => count;
}

/**
 * Puts the page's Socket.IO WebSocket behind a controllable relay to the real server, so a
 * test can cut the connection (and keep it down), or have the "server" disconnect the client.
 * Must be installed before the page opens its socket.
 */
async function controllableSocket(page: Page) {
  let blocked = false;
  const open = new Set<WebSocketRoute>();
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    if (blocked) {
      ws.close({ code: 4000, reason: 'network down (test)' });
      return;
    }
    ws.connectToServer(); // relay frames to/from the real backend
    open.add(ws);
    ws.onClose(() => open.delete(ws));
  });
  return {
    /** Drop every connection and refuse new ones (like the network going down). */
    goOffline() {
      blocked = true;
      for (const ws of open) ws.close({ code: 4000, reason: 'network down (test)' });
      open.clear();
    },
    goOnline() {
      blocked = false;
    },
    /** Server-initiated disconnect: Socket.IO DISCONNECT packet for namespace "/" ("41"). */
    serverDisconnect() {
      for (const ws of open) ws.send('41');
    },
  };
}

/** Number shown on a dashboard summary card (counts are global: all users see all equipment). */
async function statValue(page: Page, label: string): Promise<number> {
  const card = page.getByRole('link').filter({ has: page.getByText(label, { exact: true }) });
  const text = (await card.innerText()).match(/\d+/);
  return text ? Number(text[0]) : NaN;
}

test('example scenario: Tab 1 sets the laptop to In Use, Tab 2 shows it automatically', async ({
  context,
}) => {
  // Same browser context = same signed-in admin in two tabs.
  const tab1 = await context.newPage();
  await register(tab1, newUser('Admin User'));
  const laptop = unique('Dell Latitude 7440');
  await addEquipment(tab1, { name: laptop, type: 'Laptop', status: 'Available' });

  const tab2 = await context.newPage();
  await tab2.goto('/equipment');
  await expectLive(tab2);
  const tab2Status = tab2.getByRole('combobox', { name: `Status of ${laptop}` });
  await expect(tab2Status).toHaveValue('Available');
  const inUseBefore = await statValue(tab2, 'In use');
  const fetches = countListFetches(tab2);
  let navigations = 0;
  tab2.on('framenavigated', () => navigations++);

  // Tab 1: admin changes the laptop's status (details page dropdown).
  await expectLive(tab1);
  await tab1.getByLabel('Change status').selectOption('In Use');
  await expect(tab1.getByText(`"${laptop}" is now In Use`)).toBeVisible();

  // Tab 2: shows In Use by itself, with no reload, navigation or refetch.
  await expect(tab2Status).toHaveValue('In Use');
  await expect.poll(() => statValue(tab2, 'In use')).toBe(inUseBefore + 1);
  await expect(tab2.getByText(`You (another tab) set "${laptop}" to In Use`)).toBeVisible();
  expect(fetches(), 'update arrived over the socket, not by refetching').toBe(0);
  expect(navigations, 'page was not reloaded').toBe(0);

  // Backend really persisted it (MongoDB): a fresh load agrees.
  await tab2.reload();
  await expect(tab2.getByRole('combobox', { name: `Status of ${laptop}` })).toHaveValue('In Use');
});

test('a details page open in another tab updates live too', async ({ context }) => {
  const tab1 = await context.newPage();
  await register(tab1, newUser('Details Watcher'));
  const name = unique('Projector');
  await addEquipment(tab1, { name, type: 'AV', status: 'Available' });
  const detailsUrl = tab1.url();

  const tab2 = await context.newPage();
  await tab2.goto(detailsUrl);
  await expectLive(tab2);

  await tab1.goto('/equipment');
  await tab1.getByRole('combobox', { name: `Status of ${name}` }).selectOption('Maintenance');
  await expect(tab2.getByLabel('Change status')).toHaveValue('Maintenance');

  // Renamed elsewhere -> heading updates; deleted elsewhere -> "not found" state.
  await tab1.getByRole('link', { name: `Edit ${name}` }).click();
  await tab1.getByLabel('Name').fill(`${name} v2`);
  await tab1.getByRole('button', { name: 'Save changes' }).click();
  await expect(tab2.getByRole('heading', { name: `${name} v2` })).toBeVisible();

  await tab1.getByRole('button', { name: 'Delete' }).click();
  await tab1.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(tab2.getByText('Equipment not found')).toBeVisible();
});

test('WS-10: after a network drop the tab reconnects and catches up on missed changes', async ({
  context,
}) => {
  test.setTimeout(60_000);
  const admin = await context.newPage();
  await register(admin, newUser('Net Admin'));
  const name = unique('Switch');
  await addEquipment(admin, { name, type: 'Network', status: 'Available' });

  const watcher = await context.newPage();
  const net = await controllableSocket(watcher);
  await watcher.goto('/equipment');
  await expectLive(watcher);

  // Network goes down: the badge says so.
  net.goOffline();
  await expect(watcher.getByRole('status').filter({ hasText: 'Reconnecting…' })).toBeVisible();

  // A change happens while the watcher is offline; it cannot receive the event.
  await admin.goto('/equipment');
  await admin.getByRole('combobox', { name: `Status of ${name}` }).selectOption('Maintenance');
  await expect(admin.getByText(`"${name}" is now Maintenance`)).toBeVisible();
  await watcher.waitForTimeout(1500);
  await expect(watcher.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue(
    'Available',
  );

  // Network returns: auto-reconnect. The next attempt can be up to ~10s away
  // (exponential backoff capped at reconnectionDelayMax), then a re-sync shows the missed change.
  net.goOnline();
  await expectLive(watcher, 25_000);
  await expect(watcher.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue(
    'Maintenance',
    { timeout: 15_000 },
  );

  // And live events flow again after recovery.
  await admin.getByRole('combobox', { name: `Status of ${name}` }).selectOption('In Use');
  await expect(watcher.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('In Use');
});

test('WS-10: when the server disconnects the client, it reconnects by itself', async ({
  context,
}) => {
  const admin = await context.newPage();
  await register(admin, newUser('Kick Admin'));
  const name = unique('Camera');
  await addEquipment(admin, { name, type: 'Camera', status: 'Available' });

  const watcher = await context.newPage();
  const net = await controllableSocket(watcher);
  await watcher.goto('/equipment');
  await expectLive(watcher);

  // Socket.IO's client does NOT auto-reconnect after "io server disconnect"; our service must.
  net.serverDisconnect();
  await expect(watcher.getByRole('status').filter({ hasText: 'Reconnecting…' })).toBeVisible();
  await expectLive(watcher);

  await admin.goto('/equipment');
  await admin.getByRole('combobox', { name: `Status of ${name}` }).selectOption('In Use');
  await expect(watcher.getByRole('combobox', { name: `Status of ${name}` })).toHaveValue('In Use');
});
