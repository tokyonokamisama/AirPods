import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../store/app';
import { q, useModel, useRange } from '../store/model';
import { Button, Field, Note, SectionTitle, Segmented, Toggle, cx } from '../ui/primitives';
import { Stage } from '../ui/Stage';
import { rowGlow } from '../ui/StageViz';
import { DeviceArt, photoUrlFor } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { RATIO_SIZE, drawReportPages, drawShareCard, loadImage, readCardTheme, svgToImage, type CardContent, type Ratio } from '../export/render';
import { canShareFiles, canvasToBlob, saveBlob, stamp } from '../export/download';
import { buildPdf } from '../export/pdf';
import { dailyCsv, deviceSummaryCsv, recordsCsv } from '../export/csv';
import { cryptoAvailable, encodeBackup, makePayload } from '../persist/backup';
import { buildReplay } from '../stats/replay';
import { computeAchievements } from '../stats/achievements';
import { cachedSpan } from '../stats/query';
import { valueMetrics } from '../stats/value';
import { dayParts } from '../engine/dates';
import { fmtDay, fmtDuration, fmtHours, fmtInt, fmtMoney } from '../lib/format';
import { THEMES, THEME_BY_ID, type ThemeId } from '../lib/themes';
import { honestModelName } from '../engine/catalog';

type Preset = 'overview' | 'device' | 'replay' | 'badge';

function hashParams() {
  const qs = location.hash.split('?')[1] ?? '';
  return new URLSearchParams(qs);
}

export default function ShareStudio() {
  const m = useModel();
  const r = useRange();
  const prefs = useApp((s) => s.prefs);
  const showToast = useApp((s) => s.showToast);
  const params = useMemo(hashParams, []);
  const [preset, setPreset] = useState<Preset>(params.get('replay') ? 'replay' : params.get('badge') ? 'badge' : 'overview');
  const [ratio, setRatio] = useState<Ratio>('9:16');
  const [deviceId, setDeviceId] = useState<string>('');
  const [year, setYear] = useState<number>(Number(params.get('replay')) || (m?.years[m.years.length - 1] ?? new Date().getFullYear()));
  const [badgeId, setBadgeId] = useState(params.get('badge') ?? 'h100');
  const [cardTheme, setCardTheme] = useState<ThemeId | 'current'>('current');
  const [f, setF] = useState({ image: true, name: true, total: true, span: true, exactDates: false, avg: true, cost: false, yearly: true, custom: '' });
  const artRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [pwOn, setPwOn] = useState(false);
  const [rawOk, setRawOk] = useState(false);

  const topIdx = useMemo(() => {
    if (!m || !r) return -1;
    let best = -1;
    let bv = -1;
    for (const i of m.activeProfiles) {
      const v = q(m, i, r.from, r.to).totalSecs;
      if (v > bv && !m.profiles[i].excluded) {
        bv = v;
        best = i;
      }
    }
    return best;
  }, [m, r]);
  const devIdx = m ? Math.max(0, m.profiles.findIndex((p) => p.id === deviceId)) : 0;
  const artIdx = preset === 'device' ? (deviceId ? devIdx : topIdx) : topIdx;
  const artProfile = m && artIdx >= 0 ? m.profiles[artIdx] : null;

  const content = useMemo<CardContent | null>(() => {
    if (!m || !r) return null;
    const span = (from: number, to: number) => (f.exactDates ? `${fmtDay(from)} – ${fmtDay(to)}` : `${dayParts(from).y} – ${dayParts(to).y}`);
    if (preset === 'replay') {
      const d = buildReplay(m.cube, m.profiles, year, m.eventDays, m.todayDay);
      const stats: CardContent['stats'] = [];
      if (f.yearly) {
        stats.push({ label: '有声的日子', value: `${fmtInt(d.stats.activeDays)} 天` });
        if (d.topMonth) stats.push({ label: '最多的月份', value: `${d.topMonth.m} 月` });
        if (d.peakPeriod) stats.push({ label: '最爱的时段', value: d.peakPeriod.name });
        stats.push({ label: '用过的耳机', value: `${d.devices.length} 副` });
      }
      if (f.name && d.top) stats.unshift({ label: '年度耳机', value: d.top.name });
      if (f.avg) stats.push({ label: '日均', value: fmtDuration(d.stats.avgPerDay) });
      return { kicker: 'Replay · 年度聆听档案', title: `${year} 年`, bigValue: f.total ? fmtHours(d.stats.totalSecs) : '♪', bigUnit: f.total ? '小时' : '', stats, customText: f.custom };
    }
    if (preset === 'badge') {
      const a = computeAchievements(m.cube, m.profiles.map((p) => p.name)).find((x) => x.id === badgeId);
      return { kicker: '聆听成就', title: a?.title ?? '成就', bigValue: a?.unlocked ? '已解锁' : `${Math.round((a?.progress ?? 0) * 100)}%`, bigUnit: '', stats: [{ label: '说明', value: (a?.description ?? '').slice(0, 18) }, ...(a?.unlockedDay !== null && a?.unlockedDay !== undefined && f.exactDates ? [{ label: '解锁日期', value: fmtDay(a.unlockedDay) }] : a?.unlockedDay ? [{ label: '解锁年份', value: `${dayParts(a.unlockedDay).y}` }] : [])], customText: f.custom };
    }
    if (preset === 'device' && artProfile) {
      const i = artIdx;
      const s = q(m, i, r.from, r.to);
      const sp = cachedSpan(m.cube, i);
      const all = q(m, i, m.cube.dayMin, m.cube.dayMax);
      const v = valueMetrics(artProfile.purchase, all.totalSecs, all.activeDays, m.todayDay, sp?.[1] ?? null);
      const stats: CardContent['stats'] = [];
      if (f.span && sp) stats.push({ label: '陪伴', value: span(sp[0], sp[1]) });
      if (f.avg) stats.push({ label: '活跃日平均', value: fmtDuration(s.avgPerActiveDay) });
      stats.push({ label: '使用天数', value: `${fmtInt(s.activeDays)} 天` });
      if (f.cost && v?.costPerHour) stats.push({ label: '每小时购买成本', value: fmtMoney(v.costPerHour, artProfile.purchase?.currency || '¥') });
      return { kicker: r.label, title: f.name ? artProfile.name : honestModelName(artProfile.modelId, artProfile.confidence), bigValue: f.total ? fmtHours(s.totalSecs) : '♪', bigUnit: f.total ? '小时' : '', stats, customText: f.custom };
    }
    const s = q(m, m.U, r.from, r.to);
    const stats: CardContent['stats'] = [];
    if (f.span) stats.push({ label: '时间跨度', value: span(s.coverageFrom, s.coverageTo) });
    if (f.avg) stats.push({ label: '每日平均', value: fmtDuration(s.avgPerDay) });
    stats.push({ label: '有记录的天数', value: `${fmtInt(s.activeDays)} 天` });
    if (f.name && artProfile) stats.push({ label: '最常使用', value: artProfile.name });
    if (f.cost && artProfile) {
      const all = q(m, artIdx, m.cube.dayMin, m.cube.dayMax);
      const v = valueMetrics(artProfile.purchase, all.totalSecs, all.activeDays, m.todayDay, null);
      if (v?.costPerHour) stats.push({ label: `${artProfile.name} 每小时成本`, value: fmtMoney(v.costPerHour, artProfile.purchase?.currency || '¥') });
    }
    return { kicker: r.label, title: '我的聆听档案', bigValue: f.total ? fmtHours(s.totalSecs) : '♪', bigUnit: f.total ? '小时' : '', stats, customText: f.custom };
  }, [m, r, preset, year, badgeId, f, artProfile, artIdx]);

  // Render preview.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!content || !canvasRef.current) return;
      let art: HTMLImageElement | null = null;
      let photo = false;
      if (f.image && preset !== 'badge' && artProfile) {
        try {
          if (artProfile.image) {
            art = await loadImage(artProfile.image);
            photo = true;
          } else {
            const official = photoUrlFor(artProfile.modelId, artProfile.confidence, artProfile.maxColor);
            if (official) art = await loadImage(official);
            else if (artRef.current) art = await svgToImage(artRef.current);
          }
        } catch {
          art = null;
        }
      }
      if (cancelled) return;
      let th = readCardTheme();
      if (cardTheme !== 'current') {
        const def = THEME_BY_ID[cardTheme];
        const v = th.dark ? def.dark : def.light;
        th = { ...th, bg0: v.bg0, bg1: v.bg1, glow: v.glow, accent: v.accent };
      }
      drawShareCard(canvasRef.current!, ratio, { ...content, art, artIsPhoto: photo }, th);
    })();
    return () => {
      cancelled = true;
    };
  }, [content, ratio, f.image, artProfile, preset, cardTheme, prefs]);

  if (!m || !r) return null;
  const achievements = computeAchievements(m.cube, m.profiles.map((p) => p.name)).filter((a) => a.unlocked);
  const [cw, ch] = RATIO_SIZE[ratio];

  const exportImage = async (type: 'image/png' | 'image/jpeg', share = false) => {
    if (!canvasRef.current) return;
    setBusy(type);
    try {
      const blob = await canvasToBlob(canvasRef.current, type, 0.92);
      const res = await saveBlob(blob, `SoundArchive-${preset}-${stamp()}.${type === 'image/png' ? 'png' : 'jpg'}`, share);
      showToast(res === 'shared' ? '已打开系统分享' : '图片已在本机生成并下载', 'good');
    } catch {
      showToast('图片生成失败', 'warn');
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = async () => {
    setBusy('pdf');
    try {
      await new Promise((res) => setTimeout(res, 30));
      const pages = drawReportPages(m, r.from, r.to, r.label);
      const jpegs = await Promise.all(pages.map(async (c) => ({ jpeg: new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()), width: c.width, height: c.height })));
      await saveBlob(buildPdf(jpegs), `SoundArchive-report-${stamp()}.pdf`);
      showToast('PDF 报告已在本机生成', 'good');
    } catch {
      showToast('PDF 生成失败', 'warn');
    } finally {
      setBusy(null);
    }
  };

  const exportBackup = async (kind: 'soundarchive' | 'json') => {
    setBusy(kind);
    try {
      const payload = makePayload(m.dataset, m.profiles, prefs, useApp.getState().lyrics);
      if (kind === 'json') {
        await saveBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), `SoundArchive-backup-${stamp()}.json`);
      } else {
        const bytes = await encodeBackup(payload, pwOn && pw ? pw : undefined);
        await saveBlob(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), `SoundArchive-${stamp()}${pwOn && pw ? '-encrypted' : ''}.soundarchive`);
      }
      showToast('备份已导出到本机', 'good');
    } catch {
      showToast('备份导出失败', 'warn');
    } finally {
      setBusy(null);
    }
  };

  const toggle = (k: keyof typeof f) => (v: boolean) => setF((x) => ({ ...x, [k]: v }));

  return (
    <div className="space-y-12 sm:space-y-16">
      <Stage glow={rowGlow(m, m.U)} data-testid="share-stage">
        <div className="grid items-center gap-10 px-6 py-10 sm:px-12 sm:py-14 lg:grid-cols-[1fr_1.05fr]">
          <div className="relative z-10 min-w-0">
          <div className="eyebrow">分享卡片</div>
          <h2 className="display-title mt-4 text-[40px] sm:text-[60px]">
            把聆听的时光，
            <br />
            做成一张卡片。
          </h2>
          <p className="mb-8 mt-4 max-w-md text-[15px] leading-relaxed text-fg2">在本机生成图片，预览后再决定是否分享。</p>
          <div className="flex flex-wrap gap-2">
            <Segmented size="sm" label="卡片类型" value={preset} onChange={setPreset} options={[{ value: 'overview', label: '总览' }, { value: 'device', label: '单副耳机' }, { value: 'replay', label: '年度回顾' }, { value: 'badge', label: '成就' }]} />
            <Segmented size="sm" label="比例" value={ratio} onChange={setRatio} options={(['9:16', '3:4', '1:1', '16:9'] as Ratio[]).map((x) => ({ value: x, label: x }))} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {preset === 'device' && (
              <select className="field !w-auto" value={deviceId || m.profiles[topIdx]?.id} onChange={(e) => setDeviceId(e.target.value)} aria-label="选择耳机">
                {m.activeProfiles.map((i) => (
                  <option key={m.profiles[i].id} value={m.profiles[i].id}>
                    {m.profiles[i].name}
                  </option>
                ))}
              </select>
            )}
            {preset === 'replay' && (
              <select className="field !w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="年份">
                {m.years.map((y) => (
                  <option key={y} value={y}>
                    {y} 年
                  </option>
                ))}
              </select>
            )}
            {preset === 'badge' && (
              <select className="field !w-auto" value={badgeId} onChange={(e) => setBadgeId(e.target.value)} aria-label="成就">
                {achievements.length === 0 && <option value="">暂无已解锁成就</option>}
                {achievements.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            )}
            <select className="field !w-auto" value={cardTheme} onChange={(e) => setCardTheme(e.target.value as ThemeId | 'current')} aria-label="卡片主题">
              <option value="current">当前主题</option>
              {THEMES.filter((t) => t.id !== 'adaptive').map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.subtitle}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon="download" disabled={!!busy} onClick={() => void exportImage('image/png')} data-testid="export-png">
              下载 PNG
            </Button>
            <Button icon="download" disabled={!!busy} onClick={() => void exportImage('image/jpeg')} data-testid="export-jpeg">
              下载 JPEG
            </Button>
            {canShareFiles() && (
              <Button icon="share" disabled={!!busy} onClick={() => void exportImage('image/png', true)}>
                分享 / 存储到照片
              </Button>
            )}
          </div>
          </div>
          <div className="min-w-0">
          <div className="flex justify-center" data-testid="share-preview">
            <canvas ref={canvasRef} className="h-auto max-h-[640px] w-auto max-w-full rounded-[20px]"  style={{ aspectRatio: `${cw} / ${ch}`, boxShadow: '0 30px 80px -20px color-mix(in srgb, var(--glow) 55%, transparent), 0 0 0 1px rgba(255,255,255,0.08)' }} aria-label="分享卡片预览" />
          </div>
          </div>
        </div>
      </Stage>

        <section className="border-t border-line pt-6">
          <div className="text-[20px] font-bold tracking-[-0.02em] sm:text-[24px]">卡片内容</div>
          <p className="mt-1 text-[12px] text-fg3">默认隐藏具体日期、价格与设备标识等可能透露生活规律的信息。卡片永远不包含每日的具体聆听时刻和设备唯一标识。</p>
          <div className="mt-3 grid gap-x-12 sm:grid-cols-2">
            <Toggle checked={f.image} onChange={toggle('image')} label="设备图片" />
            <Toggle checked={f.name} onChange={toggle('name')} label="耳机名称" description="关闭后只显示通用型号" />
            <Toggle checked={f.total} onChange={toggle('total')} label="累计聆听时长" />
            <Toggle checked={f.span} onChange={toggle('span')} label="使用日期跨度" />
            <Toggle checked={f.exactDates} onChange={toggle('exactDates')} label="显示具体日期" description="默认只显示年份" />
            <Toggle checked={f.avg} onChange={toggle('avg')} label="每日平均使用时间" />
            <Toggle checked={f.cost} onChange={toggle('cost')} label="每小时购买成本" description="会间接透露购买价格" />
            {preset === 'replay' && <Toggle checked={f.yearly} onChange={toggle('yearly')} label="年度统计" />}
          </div>
          <Field label="自定义文案（可选）">
            <textarea className="field mt-1 min-h-[70px]" maxLength={80} value={f.custom} onChange={(e) => setF((x) => ({ ...x, custom: e.target.value }))} placeholder="例如：谢谢你陪我度过的每一段路。" />
          </Field>
        </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <section className="border-t border-line pt-6">
          <SectionTitle title={<span className="text-[21px]">报告与数据</span>} subtitle={`时间范围：${r.label}`} />
          <div className="space-y-3">
            <ExportRow icon="file" title="PDF 报告" desc="两页 A4：总览、设备、趋势、时段与音频暴露。" action={<Button size="sm" disabled={!!busy} onClick={() => void exportPdf()} data-testid="export-pdf">{busy === 'pdf' ? '生成中…' : '生成 PDF'}</Button>} />
            <ExportRow icon="grid" title="每日统计 CSV" desc="每天的全部耳机时长、等效音量与各设备时长。" action={<Button size="sm" onClick={() => void saveBlob(dailyCsv(m, r.from, r.to), `SoundArchive-daily-${stamp()}.csv`)} data-testid="export-csv">导出</Button>} />
            <ExportRow icon="headphones" title="设备汇总 CSV" desc="每副耳机的时长、天数、音量、购买成本。" action={<Button size="sm" onClick={() => void saveBlob(deviceSummaryCsv(m, r.from, r.to), `SoundArchive-devices-${stamp()}.csv`)}>导出</Button>} />
            <ExportRow
              icon="database"
              title="原始耳机记录 CSV"
              desc="逐条记录（含精确的开始/结束时间），可重新导入。包含你的生活作息信息，请谨慎保存。"
              action={
                <div className="flex flex-col items-end gap-1">
                  <label className="flex items-center gap-1.5 text-[12px] text-fg2">
                    <input type="checkbox" checked={rawOk} onChange={(e) => setRawOk(e.target.checked)} /> 我了解
                  </label>
                  <Button size="sm" disabled={!rawOk} onClick={() => void saveBlob(recordsCsv(m), `SoundArchive-records-${stamp()}.csv`)}>
                    导出
                  </Button>
                </div>
              }
            />
          </div>
        </section>
        <section className="border-t border-line pt-6">
          <SectionTitle title={<span className="text-[21px]">备份</span>} subtitle="包含耳机记录、设备档案、购买信息与主题设置" />
          <Toggle checked={pwOn} onChange={setPwOn} label="使用密码加密" description={cryptoAvailable() ? 'PBKDF2‑SHA256（60 万次迭代）+ AES‑256‑GCM，在本机完成。忘记密码将无法恢复。' : '当前页面不是安全上下文（HTTPS / localhost），浏览器不提供加密接口。'} disabled={!cryptoAvailable()} />
          {pwOn && <input type="password" className="field mt-2" placeholder="设置备份密码（至少 8 位）" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" aria-label="备份密码" />}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon="download" disabled={!!busy || (pwOn && pw.length < 8)} onClick={() => void exportBackup('soundarchive')} data-testid="export-backup">
              {busy === 'soundarchive' ? '正在生成…' : '导出 .soundarchive'}
            </Button>
            <Button icon="download" disabled={!!busy} onClick={() => void exportBackup('json')}>
              导出 JSON 备份
            </Button>
          </div>
          <Note className="mt-4">浏览器本地存储可能因系统清理、隐私模式或存储配额而丢失。定期导出备份，并保存在你信任的位置。恢复时在首页或右上角「导入」中选择备份文件即可。</Note>
        </section>
      </div>

      {/* Hidden source for the device illustration rendered into the card. */}
      <div className={cx('pointer-events-none fixed -left-[9999px] top-0 opacity-0')} aria-hidden="true">
        {artProfile && <DeviceArt ref={artRef} modelId={artProfile.modelId} maxColor={artProfile.maxColor} confidence={artProfile.confidence} size={600} />}
      </div>
      <p className="flex items-center gap-1.5 px-2 text-[12px] text-fg3">
        <Icon name="lock" size={13} /> 图片、PDF、CSV 和备份全部在本机浏览器中生成，不经过任何服务器。
      </p>
    </div>
  );
}

function ExportRow({ icon, title, desc, action }: { icon: string; title: string; desc: string; action: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[var(--fill)] p-3.5">
      <span className="text-accent">
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-medium">{title}</div>
        <div className="text-[12px] text-fg2">{desc}</div>
      </div>
      {action}
    </div>
  );
}
