import { expect, test } from '@playwright/test';
import { waitOverview } from './helpers';

test('fullscreen (immersive) mode hides chrome, navigates and exits', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-testid=demo-button]').click();
  await waitOverview(page);
  await page.locator('[data-testid=enter-immersive]').click();
  await expect(page.locator('html')).toHaveAttribute('data-immersive', 'true');
  await expect(page.locator('[data-testid=immersive-bar]')).toBeVisible();
  await expect(page.locator('header')).toHaveCount(0);
  // The stage fills the viewport.
  const box = await page.locator('[data-testid=hero]').boundingBox();
  const vp = page.viewportSize()!;
  expect(Math.round(box!.width)).toBeGreaterThanOrEqual(vp.width - 2);
  expect(box!.height).toBeGreaterThanOrEqual(vp.height - 2);
  // Navigate from the capsule.
  await page.mouse.move(vp.width / 2, vp.height / 2);
  await page.locator('[data-testid=immersive-bar] button[title=分析]').click();
  await expect(page.locator('[data-testid=analysis-stage]')).toBeVisible();
  // Esc leaves immersive mode; F enters it again.
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-immersive', 'false');
  await expect(page.locator('header')).toHaveCount(1);
  await page.keyboard.press('f');
  await expect(page.locator('html')).toHaveAttribute('data-immersive', 'true');
  await page.mouse.move(10, 10);
  await page.locator('[data-testid=exit-immersive]').click();
  await expect(page.locator('html')).toHaveAttribute('data-immersive', 'false');
});
