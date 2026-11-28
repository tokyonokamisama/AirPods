import { expect, test } from '@playwright/test';
import { num, waitOverview } from './helpers';

test.describe('UI flows', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-testid=demo-button]').click();
    await waitOverview(page);
  });

  test('demo data is clearly labelled as synthetic', async ({ page }) => {
    await expect(page.getByText('合成演示数据', { exact: false }).filter({ visible: true }).first()).toBeVisible();
  });

  test('time range switching updates numbers', async ({ page }) => {
    const heroNum = page.locator('[data-testid=hero] .hero-num').first();
    const all = num((await heroNum.getAttribute('aria-label')) ?? '');
    await page.getByRole('tab', { name: '30天' }).click();
    await expect.poll(async () => num((await heroNum.getAttribute('aria-label')) ?? '')).toBeLessThan(all);
    const d30 = num((await heroNum.getAttribute('aria-label')) ?? '');
    expect(d30).toBeGreaterThan(0);
    expect(d30).toBeLessThan(all);
    await expect(page.getByText(/截至/).first()).toBeVisible();
  });

  test('every page renders without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const h of ['devices', 'analysis/trends', 'analysis/calendar', 'analysis/habits', 'analysis/compare', 'analysis/exposure', 'achievements', 'share', 'privacy', 'settings', 'guide', 'more']) {
      await page.goto(`/#/${h}`);
      await page.waitForTimeout(700);
    }
    expect(errors).toEqual([]);
  });

  test('calendar day detail opens', async ({ page }) => {
    await page.goto('/#/analysis/calendar');
    const cell = page.locator('[data-testid=calendar-grid] button[aria-label*="小时"], [data-testid=calendar-grid] button[aria-label*="分钟"]').first();
    await cell.click();
    await expect(page.locator('[data-testid=day-sheet]')).toBeVisible();
  });

  test('device purchase info drives the value card (4000 / hours)', async ({ page }) => {
    await page.goto('/#/devices');
    await page.getByRole('button', { name: '购买信息', exact: true }).click();
    await page.locator('[data-testid=price-input]').fill('4000');
    await page.locator('[data-testid=purchase-save]').click();
    await expect(page.locator('[data-testid=value-card]')).toContainText('/ 小时');
    await expect(page.locator('[data-testid=value-card]')).toContainText('购买价 ¥4,000');
  });

  test('replay: keyboard navigation reaches the summary', async ({ page }) => {
    await page.goto('/#/replay');
    await expect(page.locator('[data-testid=replay]')).toBeVisible();
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(450);
    }
    await expect(page.locator('[data-testid=replay-summary]')).toBeInViewport({ timeout: 10_000 });
  });

  test('themes and appearance apply', async ({ page }) => {
    await page.goto('/#/settings');
    await page.locator('[data-testid=theme-sakura]').click();
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    expect(['#e0457b', '#ff6f9d']).toContain(accent);
    await page.getByRole('tab', { name: '深色' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
    await page.getByRole('tab', { name: '浅色' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
  });

  test('achievements never reward loudness or late-night listening', async ({ page }) => {
    await page.goto('/#/achievements');
    const text = await page.locator('[data-testid=achievements]').innerText();
    expect(text).not.toMatch(/熬夜|大声|最响|深夜达人/);
  });
});
