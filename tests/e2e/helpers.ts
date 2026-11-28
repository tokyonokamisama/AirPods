import { expect, type Page } from '@playwright/test';
import { join } from 'node:path';

export const FIX = (name: string) => join(process.cwd(), 'tests', 'fixtures', 'generated', name);

export async function importFromLanding(page: Page, file: string) {
  await page.goto('/');
  await page.locator('[data-testid=landing-file]').setInputFiles(FIX(file));
}

export async function waitOverview(page: Page) {
  await expect(page.locator('[data-testid=hero]')).toBeVisible({ timeout: 60_000 });
}

/** Imports through the top-bar input when data already exists. */
export async function importMore(page: Page, file: string) {
  await page.locator('header input[type=file]').setInputFiles(FIX(file));
}

/** Reads "label → value" pairs from the privacy center <dl> lists. */
export async function readKV(page: Page, label: string): Promise<string> {
  const row = page.locator('dl > div', { has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).first();
  return (await row.locator('dd').innerText()).trim();
}

export const num = (s: string) => Number(s.replace(/[^\d.]/g, ''));
