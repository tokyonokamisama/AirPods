import { expect, test } from '@playwright/test';
import { importFromLanding, waitOverview } from './helpers';

// Test lines below are made up for this test; the app ships no song lyrics.
test('flowing lyrics: add a snippet, see it behind the stage, turn it off', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-testid=demo-button]').click();
  await expect(page.locator('[data-testid=hero]')).toBeVisible();
  // Demo shows original sample lines.
  await expect(page.locator('[data-testid=hero] [data-testid=lyric-drift]')).toContainText('SoundArchive 原创');
  // The lines really flow: the highlighted line changes within a few seconds.
  const active = page.locator('[data-testid=hero] .lyric-line[data-active=true]');
  const first = await active.innerText();
  await expect.poll(() => active.innerText(), { timeout: 8000 }).not.toBe(first);

  await page.goto('/#/lyrics');
  await expect(page.locator('[data-testid=lyrics-stage]')).toBeVisible();
  await expect(page.locator('[data-testid=lyric-save]')).toBeDisabled();
  await page.locator('[data-testid=lyric-title]').fill('测试歌曲');
  await page.locator('[data-testid=lyric-artist]').fill('测试歌手');
  await page.locator('[data-testid=lyric-text]').fill('[00:12.00]测试第一句\n\n测试第二句');
  await page.locator('[data-testid=lyric-save]').click();
  await expect(page.locator('[data-testid=lyric-list] li')).toHaveCount(1);
  await expect(page.locator('[data-testid=lyric-list]')).toContainText('2 句 · 所有页面');

  await page.goto('/#/overview');
  const drift = page.locator('[data-testid=hero] [data-testid=lyric-drift]');
  await expect(drift).toContainText('测试第一句');
  await expect(drift).toContainText('测试歌曲 · 测试歌手');
  await expect(drift).not.toContainText('SoundArchive 原创');
  await expect(drift).toHaveAttribute('aria-hidden', 'true');

  await page.goto('/#/lyrics');
  await page.getByRole('tab', { name: '关闭' }).click();
  await page.goto('/#/overview');
  await expect(page.locator('[data-testid=hero]')).toBeVisible();
  await expect(page.locator('[data-testid=hero] [data-testid=lyric-drift]')).toHaveCount(0);

  await page.goto('/#/lyrics');
  await page.locator('[data-testid=lyric-delete]').click();
  await expect(page.locator('[data-testid=lyric-list]')).toHaveCount(0);
});

test('real data without lyrics shows a quiet "add lyrics" link on the stage', async ({ page }) => {
  await importFromLanding(page, 'single.zip');
  await waitOverview(page);
  await expect(page.locator('[data-testid=hero] [data-testid=lyric-drift]')).toHaveCount(0);
  await page.locator('[data-testid=lyric-hint]').click();
  await expect(page.locator('[data-testid=lyrics-stage]')).toBeVisible();
  await page.locator('[data-testid=lyric-title]').fill('测试歌曲');
  await page.locator('[data-testid=lyric-text]').fill('测试第一句\n测试第二句');
  await page.locator('[data-testid=lyric-save]').click();
  await page.goto('/#/overview');
  await expect(page.locator('[data-testid=hero] [data-testid=lyric-drift]')).toContainText('测试第一句');
  await expect(page.locator('[data-testid=lyric-hint]')).toHaveCount(0);
});
