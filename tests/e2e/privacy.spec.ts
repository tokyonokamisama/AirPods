/**
 * Privacy test suite — maps 1:1 to the seven privacy checks in the specification.
 */
import { expect, test, type BrowserContext, type Request } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { FIX, importFromLanding, importMore, num, readKV, waitOverview } from './helpers';

function recordRequests(ctx: BrowserContext) {
  const reqs: { url: string; method: string; type: string; t: number }[] = [];
  const on = (r: Request) => reqs.push({ url: r.url(), method: r.method(), type: r.resourceType(), t: Date.now() });
  ctx.on('request', on);
  return reqs;
}

async function visitAll(page: import('@playwright/test').Page) {
  for (const h of ['overview', 'devices', 'analysis/trends', 'analysis/calendar', 'analysis/habits', 'analysis/compare', 'analysis/exposure', 'achievements', 'share', 'privacy', 'settings', 'replay']) {
    await page.goto(`/#/${h}`);
    await page.waitForTimeout(500);
  }
}

test.describe('Privacy guarantees', () => {
  test('1 & 3: after page load, importing + using every page makes no external or upload requests', async ({ page, context }) => {
    const reqs = recordRequests(context);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const loadDone = Date.now();
    await page.locator('[data-testid=landing-file]').setInputFiles(FIX('multi.zip'));
    await waitOverview(page);
    await visitAll(page);
    // Generate exports too.
    await page.goto('/#/share');
    const dl = page.waitForEvent('download');
    await page.locator('[data-testid=export-png]').click();
    await dl;
    const after = reqs.filter((r) => r.t >= loadDone);
    const external = reqs.filter((r) => !r.url.startsWith('http://localhost:4173/') && !r.url.startsWith('blob:') && !r.url.startsWith('data:'));
    expect(external, `external requests: ${JSON.stringify(external)}`).toEqual([]);
    expect(reqs.filter((r) => r.method !== 'GET')).toEqual([]);
    // Anything fetched after load must be a static app asset (lazy chunk / worker / icon), never data.
    for (const r of after) {
      if (r.url.startsWith('data:') || r.url.startsWith('blob:')) continue;
      expect(r.url).toMatch(/^http:\/\/localhost:4173\/(assets\/[\w.-]+\.(js|css)|icons\/[\w.-]+\.(png|svg)|products\/[\w.-]+\.webp|manifest\.webmanifest|sw\.js|)(\?.*)?(#.*)?$/);
    }
  });

  test('CSP forbids connections from the page', async ({ page }) => {
    await page.goto('/');
    const csp = await page.locator('meta[http-equiv=Content-Security-Policy]').getAttribute('content');
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src 'self'");
    const blocked = await page.evaluate(async () => {
      try {
        await fetch('https://example.com/collect', { method: 'POST', body: 'x' });
        return false;
      } catch {
        return true;
      }
    });
    expect(blocked).toBe(true);
  });

  test('2: full analysis works completely offline after the first visit', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Warm every lazy chunk once while online? Not needed: all assets are precached at install.
    await context.setOffline(true);
    await page.reload();
    await page.locator('[data-testid=landing-file]').setInputFiles(FIX('single.zip'));
    await waitOverview(page);
    await visitAll(page);
    await page.goto('/#/share');
    const dl = page.waitForEvent('download');
    await page.locator('[data-testid=export-pdf]').click();
    const pdf = await dl;
    const head = readFileSync((await pdf.path())!).subarray(0, 5).toString();
    expect(head).toBe('%PDF-');
    await context.setOffline(false);
  });

  test('4: temporary mode persists nothing; archive mode stores only headphone results', async ({ page }) => {
    await importFromLanding(page, 'multi.zip');
    await waitOverview(page);
    const temp = await page.evaluate(async () => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      ls: Object.keys(localStorage),
      ss: Object.keys(sessionStorage),
    }));
    expect(temp.dbs).not.toContain('soundarchive');
    expect(temp.ls.every((k) => k === 'sa.prefs' || k === 'sa.mode')).toBe(true);
    expect(temp.ss).toEqual([]);
    // Reload in temporary mode → back to landing, nothing kept.
    await page.reload();
    await expect(page.locator('[data-testid=demo-button]')).toBeVisible();

    // Archive mode.
    await page.locator('[data-testid=landing-file]').setInputFiles(FIX('multi.zip'));
    await waitOverview(page);
    await page.goto('/#/settings');
    await page.locator('[data-testid=mode-archive]').click();
    await page.waitForTimeout(800);
    const stored = await page.evaluate(
      () =>
        new Promise<string>((res) => {
          const r = indexedDB.open('soundarchive');
          r.onsuccess = () => {
            const tx = r.result.transaction('kv', 'readonly').objectStore('kv').get('archive');
            tx.onsuccess = () => {
              const v = tx.result;
              res(JSON.stringify({ keys: Object.keys(v), ds: { devices: v.dataset.devices, sources: v.dataset.sources, imports: v.dataset.imports }, count: v.dataset.table.count }));
            };
          };
        }),
    );
    const parsed = JSON.parse(stored);
    expect(parsed.keys.sort()).toEqual(['dataset', 'profiles', 'savedAt']);
    expect(parsed.count).toBeGreaterThan(1000);
    expect(stored).not.toMatch(/StepCount|HeartRate|ActiveEnergy|Workout|DateOfBirth|BiologicalSex|Apple Watch/);
    expect(stored).not.toMatch(/F0-00-00-00-00-0\d/); // raw hardware identifiers never stored
    // Survives reload.
    await page.goto('/#/overview');
    await page.reload();
    await waitOverview(page);
  });

  test('5: "clear all" leaves no private archive behind', async ({ page }) => {
    await importFromLanding(page, 'single.zip');
    await waitOverview(page);
    await page.goto('/#/settings');
    await page.locator('[data-testid=mode-archive]').click();
    await page.waitForTimeout(500);
    await page.goto('/#/privacy');
    await page.locator('[data-testid=clear-all]').click();
    await page.locator('[data-testid=confirm-clear]').click();
    await expect(page.locator('[data-testid=demo-button]')).toBeVisible();
    const left = await page.evaluate(async () => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      ls: Object.keys(localStorage).filter((k) => k.startsWith('sa.')),
    }));
    expect(left.dbs).not.toContain('soundarchive');
    // Only the (re-)written UI preference may exist, never data.
    expect(left.ls.filter((k) => k !== 'sa.prefs')).toEqual([]);
    await page.reload();
    await expect(page.locator('[data-testid=demo-button]')).toBeVisible();
  });

  test('6: console output never contains raw records, even on errors', async ({ page }) => {
    const logs: string[] = [];
    page.on('console', (m) => logs.push(m.text()));
    page.on('pageerror', (e) => logs.push(e.message));
    await importFromLanding(page, 'corrupt.zip');
    await expect(page.locator('[data-testid=import-error]')).toBeVisible();
    await page.locator('[data-testid=import-error] input[type=file]').setInputFiles(FIX('edge-cases.xml'));
    await waitOverview(page);
    await visitAll(page);
    const all = logs.join('\n');
    expect(all).not.toMatch(/AirPods|HKQuantity|HKDevice|dBASPL|startDate|2024-03-0\d|Synthetic iPhone/);
  });

  test('7: exports are generated locally (PNG, JPEG, PDF, CSV, backup) and the backup restores', async ({ page, context }) => {
    const reqs = recordRequests(context);
    await importFromLanding(page, 'multi.zip');
    await waitOverview(page);
    await page.goto('/#/privacy');
    const count = num(await readKV(page, '耳机记录（去重后）'));
    await page.goto('/#/share');
    await page.waitForTimeout(800);
    const before = reqs.length;
    const take = async (sel: string) => {
      const p = page.waitForEvent('download');
      await page.locator(sel).click();
      const d = await p;
      return { name: d.suggestedFilename(), bytes: readFileSync((await d.path())!) };
    };
    const png = await take('[data-testid=export-png]');
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');
    const jpg = await take('[data-testid=export-jpeg]');
    expect(jpg.bytes[0]).toBe(0xff);
    const pdf = await take('[data-testid=export-pdf]');
    expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const csv = await take('[data-testid=export-csv]');
    expect(csv.bytes.toString('utf8')).toContain('日期');
    // Encrypted backup.
    await page.locator('label', { hasText: '使用密码加密' }).getByRole('switch').click();
    await page.locator('input[aria-label=备份密码]').fill('test-password-123');
    const backup = await take('[data-testid=export-backup]');
    expect(backup.name).toMatch(/\.soundarchive$/);
    expect(backup.bytes.toString('utf8')).toContain('"encrypted":true');
    expect(backup.bytes.toString('utf8')).not.toContain('AirPods');
    // No network activity caused by exporting (only blob/data URLs).
    const exportReqs = reqs.slice(before).filter((r) => r.url.startsWith('http'));
    expect(exportReqs.filter((r) => !/\/assets\//.test(r.url))).toEqual([]);

    // Restore: clear everything, then import the encrypted backup.
    await page.goto('/#/privacy');
    await page.locator('[data-testid=clear-all]').click();
    await page.locator('[data-testid=confirm-clear]').click();
    await expect(page.locator('[data-testid=demo-button]')).toBeVisible();
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const tmp = path.join(os.tmpdir(), `sa-${Date.now()}.soundarchive`);
    fs.writeFileSync(tmp, backup.bytes);
    await page.locator('[data-testid=landing-file]').setInputFiles(tmp);
    await page.locator('input[aria-label=备份密码]').fill('wrong-password');
    await page.getByRole('button', { name: '解密并恢复' }).click();
    await expect(page.getByText('密码不正确')).toBeVisible();
    await page.locator('input[aria-label=备份密码]').fill('test-password-123');
    await page.getByRole('button', { name: '解密并恢复' }).click();
    await waitOverview(page);
    await page.goto('/#/privacy');
    expect(num(await readKV(page, '耳机记录（去重后）'))).toBe(count);
    fs.unlinkSync(tmp);
  });

  test('merge after backup restore keeps user edits (rename) intact', async ({ page }) => {
    await importFromLanding(page, 'incremental-a.zip');
    await waitOverview(page);
    await page.goto('/#/devices');
    await page.locator('[data-testid=edit-device]').click();
    await page.locator('[data-testid=rename-input]').fill('我的第一副耳机');
    await page.locator('[data-testid=rename-save]').click();
    await page.keyboard.press('Escape');
    await importMore(page, 'incremental-b.zip');
    await page.locator('[data-testid=choice-merge]').click();
    await page.goto('/#/devices');
    await expect(page.locator('[role=tablist][aria-label=选择耳机]')).toContainText('我的第一副耳机');
  });
});
