import { expect, test } from '@playwright/test';
import { FIX, importFromLanding, importMore, num, readKV, waitOverview } from './helpers';

test.describe('Import flows (production build)', () => {
  test('single-headphone export.zip → overview with real numbers', async ({ page }) => {
    await importFromLanding(page, 'single.zip');
    await waitOverview(page);
    // aria-label carries the final value (the visible number counts up).
    const hero = await page.locator('[data-testid=hero] .hero-num').first().getAttribute('aria-label');
    expect(num(hero ?? '')).toBeGreaterThan(100);
    await expect(page.locator('[data-testid=device-ranking] li')).toHaveCount(1);
    await page.goto('/#/privacy');
    await expect(page.locator('[data-testid=import-report]')).toBeVisible();
    expect(await readKV(page, '压缩包内文件')).toContain('apple_health_export/export.xml');
    expect(num(await readKV(page, '被忽略的非耳机记录'))).toBeGreaterThan(1000);
  });

  test('multiple headphones: twins, renamed device, third-party and unknown devices', async ({ page }) => {
    await importFromLanding(page, 'multi.zip');
    await waitOverview(page);
    await page.goto('/#/devices');
    await expect(page.locator('[data-testid=device-showcase]')).toBeVisible();
    const names = await page.locator('[role=tablist][aria-label=选择耳机] [role=tab]').allInnerTexts();
    const joined = names.join('|');
    expect(joined).toContain('AirPods Pro');
    expect(joined).toContain('AirPods Pro（2）'); // identical model, distinguishable by identifier
    expect(joined).toContain('AirPods Max');
    expect(joined).toContain('小白'); // renamed by the user
    expect(joined).toContain('WH-1000XM5');
    expect(joined).toContain('未知设备');
    // The renamed AirPods is identified through its model code, not its name.
    await page.locator('[role=tab]', { hasText: '小白' }).click();
    await expect(page.locator('[data-testid=device-showcase]')).toContainText('AirPods（第三代）');
    await expect(page.locator('[data-testid=device-showcase]')).toContainText('中等可信度');
  });

  test('edge cases: duplicates, overlaps, invalid dB, missing device, cross-midnight', async ({ page }) => {
    await importFromLanding(page, 'edge-cases.xml');
    await waitOverview(page);
    await page.goto('/#/privacy');
    expect(num(await readKV(page, '重复记录（已去除）'))).toBe(1);
    expect(num(await readKV(page, '无效分贝值（时长保留）'))).toBe(2);
    expect(num(await readKV(page, '重叠记录（已合并）'))).toBe(1);
    expect(num(await readKV(page, '缺少设备字段的记录'))).toBe(1);
    expect(num(await readKV(page, '耳机记录（去重后）'))).toBe(9);
  });

  test('CSV import', async ({ page }) => {
    await importFromLanding(page, 'headphones.csv');
    await waitOverview(page);
    await page.goto('/#/privacy');
    expect(num(await readKV(page, '耳机记录（去重后）'))).toBe(200);
  });

  test('incremental imports merge and de-duplicate; re-import does not double', async ({ page }) => {
    await importFromLanding(page, 'incremental-a.zip');
    await waitOverview(page);
    await page.goto('/#/privacy');
    const a = num(await readKV(page, '耳机记录（去重后）'));
    await importMore(page, 'incremental-b.zip');
    await page.locator('[data-testid=choice-merge]').click();
    await expect.poll(async () => num(await readKV(page, '耳机记录（去重后）'))).toBeGreaterThan(a);
    const b = num(await readKV(page, '耳机记录（去重后）'));
    await importMore(page, 'incremental-b.zip');
    await page.locator('[data-testid=choice-merge]').click();
    await expect(page.getByText(/新增 0 条记录，跳过 [\d,]+ 条重复记录/)).toBeVisible();
    expect(num(await readKV(page, '耳机记录（去重后）'))).toBe(b);
    // Replace keeps only the new file.
    await importMore(page, 'incremental-a.zip');
    await page.locator('[data-testid=choice-replace]').click();
    await expect.poll(async () => num(await readKV(page, '耳机记录（去重后）'))).toBe(a);
  });

  for (const [file, text] of [
    ['empty.zip', '文件是空的'],
    ['corrupt.zip', ''],
    ['truncated.zip', ''],
    ['not-health.xml', '这不是 Apple 健康导出文件'],
    ['corrupt.xml', 'XML 结构异常'],
    ['random.bin', '无法识别这个文件'],
  ] as const) {
    test(`rejects ${file} with a clear message and recovers`, async ({ page }) => {
      const logs: string[] = [];
      page.on('console', (m) => logs.push(m.text()));
      await importFromLanding(page, file);
      const err = page.locator('[data-testid=import-error]');
      await expect(err).toBeVisible();
      if (text) await expect(err).toContainText(text);
      await expect(err).toContainText('不包含任何健康记录内容');
      // Recovery: choose another file from the error sheet.
      await err.locator('input[type=file]').setInputFiles(FIX('single.zip'));
      await waitOverview(page);
      expect(logs.join('\n')).not.toMatch(/AirPods|HKQuantityType|dBASPL/);
    });
  }

  test('export without headphone data shows an explanatory empty state', async ({ page }) => {
    await importFromLanding(page, 'no-headphones.zip');
    await expect(page.getByText('这份导出中没有耳机音频记录')).toBeVisible({ timeout: 30_000 });
  });

  test('cancelling a large import stops the worker and leaves no data behind', async ({ page }) => {
    await importFromLanding(page, 'large-300MB.zip');
    await expect(page.locator('[data-testid=import-progress]')).toBeVisible();
    // Real, determinate progress (compressed bytes read) must be reported before cancelling.
    await expect(page.locator('[data-testid=import-progress]')).toContainText('已读取', { timeout: 30_000 });
    await page.locator('[data-testid=cancel-import]').click();
    await expect(page.locator('[data-testid=import-error]')).toContainText('已取消');
    await page.locator('[data-testid=import-error]').getByRole('button', { name: '关闭' }).click();
    await expect(page.locator('[data-testid=demo-button]')).toBeVisible();
    const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    expect(dbs).not.toContain('soundarchive');
  });

  test('performance: ~300 MB export parsed in the browser', async ({ page }, info) => {
    test.setTimeout(240_000);
    const t0 = Date.now();
    await importFromLanding(page, 'large-300MB.zip');
    await expect(page.locator('[data-testid=hero]')).toBeVisible({ timeout: 200_000 });
    const wall = (Date.now() - t0) / 1000;
    await page.goto('/#/privacy');
    const scanned = await readKV(page, '扫描的 XML 数据量');
    const took = await readKV(page, '处理用时');
    const records = await readKV(page, '扫描的全部记录');
    info.annotations.push({ type: 'perf', description: `scanned ${scanned} XML, ${records} records, worker time ${took}, wall ${wall.toFixed(1)} s` });
    console.log(`[perf] scanned ${scanned} XML, ${records} records, worker time ${took}, wall ${wall.toFixed(1)} s`);
    expect(num(scanned)).toBeGreaterThan(250);
  });
});
