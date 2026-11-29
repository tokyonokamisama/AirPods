import { expect, test } from '@playwright/test';
import { importFromLanding, waitOverview } from './helpers';

test('device clean-up: merge likely duplicates and exclude rarely used devices', async ({ page }) => {
  await importFromLanding(page, 'cleanup.zip');
  await waitOverview(page);
  await expect(page.locator('[data-testid=cleanup-hint]')).toContainText('2 组可能重复的耳机');
  await page.locator('[data-testid=cleanup-hint]').click();

  const card = page.locator('[data-testid=device-cleanup]');
  await expect(card.locator('[data-testid=dup-suggestion]')).toHaveCount(2);
  await expect(card).toContainText('直實的AirPods Max');
  await expect(card).toContainText('Redmi AirDots 3 Pro');
  await expect(card.locator('[data-testid=lowuse-suggestion]')).toHaveCount(2);

  const rail = page.locator('[role=tablist][aria-label=选择耳机] [role=tab]');
  const before = await rail.count();

  // Merge both duplicate pairs.
  await card.locator('[data-testid=dup-merge]').first().click();
  await expect(card.locator('[data-testid=dup-suggestion]')).toHaveCount(1);
  await card.locator('[data-testid=dup-merge]').first().click();
  await expect(card.locator('[data-testid=dup-suggestion]')).toHaveCount(0);
  await expect(rail).toHaveCount(before - 2);

  // Exclude the two rarely used devices.
  await card.getByRole('button', { name: '全部排除' }).click();
  await expect(page.locator('[data-testid=device-cleanup]')).toHaveCount(0);
  await expect(rail).toHaveCount(before - 4);
  await expect(page.locator('[data-testid=toggle-excluded]')).toContainText('已排除 2 副');

  // Excluded devices can be shown again and restored.
  await page.locator('[data-testid=toggle-excluded]').click();
  await expect(rail).toHaveCount(before - 2);
  await page.locator('[role=tab]', { hasText: 'HP Wireless Headset' }).click();
  await page.locator('[data-testid=toggle-exclude-device]').click();
  await expect(page.locator('[data-testid=toggle-exclude-device]')).toContainText('不是我的耳机');

  // Overview no longer shows the hint, and lists only non-excluded devices.
  await page.goto('/#/overview');
  await expect(page.locator('[data-testid=cleanup-hint]')).toHaveCount(0);
  await expect(page.locator('[data-testid=kpis]')).toContainText('另有 1 副已排除');
});
