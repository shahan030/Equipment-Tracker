import { Page, expect } from '@playwright/test';

let counter = 0;

/** Unique per run, so tests never collide with each other's data. */
export const unique = (label: string) => `${label} ${Date.now().toString(36)}${++counter}`;

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

export function newUser(name: string): TestUser {
  const id = `${Date.now().toString(36)}${++counter}`;
  return { name, email: `${name.split(' ')[0].toLowerCase()}.${id}@e2e.test`, password: 'e2e-password-123' };
}

/** Creates an account through the UI and lands on the dashboard. */
export async function register(page: Page, user: TestUser): Promise<void> {
  await page.goto('/auth/register');
  await page.getByLabel('Full name').fill(user.name);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password').fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

export async function login(page: Page, user: TestUser): Promise<void> {
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

/** Adds equipment through the form; ends on its details page. */
export async function addEquipment(
  page: Page,
  item: { name: string; type: string; status?: 'Available' | 'In Use' | 'Maintenance' },
): Promise<void> {
  await page.goto('/equipment/new');
  await page.getByLabel('Name').fill(item.name);
  await page.getByLabel('Type').fill(item.type);
  if (item.status) await page.getByLabel(item.status, { exact: true }).check();
  await page.getByRole('button', { name: 'Add equipment' }).click();
  await expect(page.getByRole('heading', { name: item.name })).toBeVisible();
}

/** Waits until the real-time connection badge says Live. */
export async function expectLive(page: Page, timeout?: number): Promise<void> {
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible({ timeout });
}
