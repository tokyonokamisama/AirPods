import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../store/app';
import { useModel } from '../store/model';
import { storageEstimate } from '../persist/db';
import { Button, Note, Pill, SectionTitle, Sheet, Toggle } from '../ui/primitives';
import { Stage } from '../ui/Stage';
import { rowGlow } from '../ui/StageViz';
import { DEFAULT_GLOW } from '../lib/glow';
import { Icon } from '../ui/Icon';
import { fmtBytes, fmtDay, fmtDuration, fmtInt, fmtTimeOfDay } from '../lib/format';
import { localDay } from '../engine/dates';
import { RecordFlag, type ImportReport } from '../engine/types';
import { navigate } from '../lib/router';
import { SESSION_GAP_MS } from '../stats/cube';
import { ACTIVE_DAY_MIN_SECS } from '../stats/query';

declare const __APP_VERSION__: string;

const LIMITS = [
  '健康数据不一定覆盖耳机的全部历史使用情况：只有连接到这台 iPhone（或同步到健康 App 的 Apple Watch 等）时播放的音频才会被记录。',
  '耳机连接时长不等于音频暴露记录时长：连接但没有播放、或系统没有生成样本的时间不会被计入。',
  '来自 Windows、Android、Mac 或其他设备的使用记录通常不会出现在健康数据中。',
  '部分耳机型号无法从健康数据中直接识别；用户改过名的耳机、第三方耳机和有线耳机尤其如此。',
  '无法根据该数据获取电池健康、降噪使用时长、歌曲名称或耳机实际佩戴时长。',
  '音频暴露统计是播放音量的估算，不代表听力水平，不能用于医学诊断。非 Apple/Beats 耳机的音量数值可能是估算值。',
];

const RULES = [
  ['基础时长', '每条记录的时长 = endDate − startDate。开始/结束时间无法解析、结束早于开始、时长超过 12 小时或晚于导出日期的记录视为无效；零时长记录不计入。'],
  ['去重', '同一设备、开始与结束时间完全相同、分贝值相差不超过 0.05 dB 的记录视为重复，只保留一条（不区分来源）。多次导入合并时同样适用，重复导入不会让时长翻倍。'],
  ['重叠合并', '同一设备在时间上重叠的记录先合并为连续区间再累计，避免重复计算。'],
  ['全部耳机 vs 各设备之和', '「全部耳机」是所有（未排除）设备区间的并集，即真实的时间覆盖量；不同设备同时有记录时只计算一次，因此可能小于各设备时长之和。'],
  ['本地时间与时区', '每条记录按其 startDate 中写明的 UTC 偏移换算为当地时间；跨午夜、跨整点的记录按实际覆盖时间拆分到对应的日期与小时。夏令时变化体现为不同的偏移。'],
  ['日期范围裁剪', '选择时间范围后，只统计落在范围内各日的部分；「最近 N 天」以数据中最后一天为终点。'],
  ['活跃日', `当天累计记录不少于 ${ACTIVE_DAY_MIN_SECS} 秒。`],
  ['日均', '日均 = 范围内累计时长 ÷ 覆盖天数（位于第一条与最后一条记录之间的天数）；活跃日均 = 累计时长 ÷ 活跃日数。'],
  ['连续聆听片段', `合并后的区间之间间隔不超过 ${SESSION_GAP_MS / 60000} 分钟视为同一段连续聆听（估算）。`],
  ['音量平均', '等效平均音频暴露 Leq = 10·log10(Σ tᵢ·10^(Lᵢ/10) / Σ tᵢ)，按时长进行能量加权。无效分贝值不参与。'],
  ['暴露剂量', '滚动 7 日剂量 = Σ tᵢ·10^((Lᵢ−80)/10) ÷ 40 小时，参考 WHO‑ITU H.870（80 dB(A)·40 h/周）。'],
  ['设备识别', '依据 device 字段中的名称、硬件、型号代码（社区整理的蓝牙产品 ID / Apple 型号编号）判断，并给出可信度。仅能确定系列时显示「代数未知」。无法确定时显示「未知设备」。'],
];

export default function PrivacyCenter() {
  const m = useModel();
  const mode = useApp((s) => s.mode);
  const lastSavedAt = useApp((s) => s.lastSavedAt);
  const clearAll = useApp((s) => s.clearAll);
  const [est, setEst] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);
  const [confirm, setConfirm] = useState(false);
  const [alsoCache, setAlsoCache] = useState(false);
  const [showReal, setShowReal] = useState(false);
  const swActive = typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;
  useEffect(() => {
    void storageEstimate().then(setEst);
  }, [mode, lastSavedAt]);

  const sample = useMemo(() => {
    if (!m) return [];
    const t = m.dataset.table;
    const n = Math.min(12, t.count);
    const step = Math.max(1, Math.floor(t.count / n));
    const alias = new Map<number, string>();
    const out = [];
    const first = m.cube.dayMin;
    for (let k = 0; k < n; k++) {
      const i = k * step;
      const d = t.device[i];
      if (!alias.has(d)) alias.set(d, `设备 ${String.fromCharCode(65 + alias.size)}`);
      out.push({
        i,
        dayIdx: localDay(t.start[i], t.tz[i]) - first + 1,
        realDay: localDay(t.start[i], t.tz[i]),
        start: t.start[i],
        tz: t.tz[i],
        dur: (t.end[i] - t.start[i]) / 1000,
        db: t.flags[i] & RecordFlag.InvalidValue ? NaN : t.value[i],
        dev: alias.get(d)!,
        realDev: m.profiles.find((p) => p.rawKeys.includes(m.dataset.devices[d].key))?.name ?? '',
      });
    }
    return out;
  }, [m]);

  return (
    <div className="space-y-12 sm:space-y-16">
      <Stage glow={m ? rowGlow(m, m.U) : DEFAULT_GLOW} data-testid="privacy-stage">
        <div className="grid items-center gap-10 px-6 py-10 sm:px-12 sm:py-14 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div className="relative z-10 min-w-0">
            <div className="eyebrow">隐私保护设计</div>
            <h2 className="display-title mt-4 text-[38px] sm:text-[52px]">
              你的数据，
              <br />
              只在这台设备上。
            </h2>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-fg2 sm:text-[17px]">没有服务器可以接收你的健康数据，因为根本没有服务器。页面在技术上无法建立任何网络连接。</p>
            <div className="mt-8 grid max-w-md grid-cols-3 divide-x divide-[var(--hairline)]">
              {[
                ['0', '网络连接'],
                [mode === 'archive' ? '本地档案' : '临时', '存储模式'],
                [m ? fmtInt(m.dataset.table.count) : '0', '耳机记录'],
              ].map(([v, l], i) => (
                <div key={l} className={i === 0 ? 'pr-3 sm:pr-6' : 'px-3 sm:px-6'}>
                  <div className="text-[18px] font-semibold tracking-tight sm:text-[24px]">{v}</div>
                  <div className="mt-1 text-[12px] text-fg3">{l}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
          {[
            ['cpu', '本地处理', '文件通过 File API 在浏览器内分块读取，由 Web Worker 流式解压与解析，从不上传。'],
            ['wifiOff', '禁止网络连接', `正式构建使用严格的内容安全策略：connect-src 'none'，页面无法发起任何 fetch / XHR / WebSocket；脚本只允许来自本站。没有统计、追踪、广告或遥测。`],
            ['database', '最小化保存', '只提取耳机相关记录；原始健康数据只存在于解析过程的内存中，完成即释放。默认不持久化任何数据。'],
            ['lock', '由你控制', '开启本地档案后才把耳机分析结果写入 IndexedDB；可随时一键清除。错误信息与日志不包含任何记录内容。'],
          ].map(([ic, t, d]) => (
            <div key={t} className="flex gap-3 rounded-2xl bg-white/[0.06] p-4">
              <span style={{ color: 'var(--glow)' }}>
                <Icon name={ic} size={20} />
              </span>
              <div>
                <div className="text-[15px] font-semibold">{t}</div>
                <div className="mt-1 text-[13px] leading-relaxed text-fg2">{d}</div>
              </div>
            </div>
          ))}
        </div>
        </div>
      </Stage>

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[21px]">存储状态</span>} />
        <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-[14px] sm:grid-cols-2">
          <KV k="当前存储模式" v={<Pill tone={mode === 'archive' ? 'accent' : 'neutral'}>{mode === 'archive' ? '本地档案模式' : '临时模式'}</Pill>} />
          <KV k="上次保存" v={mode === 'archive' && lastSavedAt ? new Date(lastSavedAt).toLocaleString('zh-CN') : mode === 'archive' ? '尚未保存' : '不保存'} />
          <KV k="本站占用的浏览器存储" v={est ? `${fmtBytes(est.usage)}（配额 ${fmtBytes(est.quota)}）` : '浏览器未提供'} />
          <KV k="持久化存储授权" v={est ? (est.persisted ? '已授权（不易被系统清理）' : '未授权（空间紧张时可能被清理）') : '—'} />
          <KV k="离线缓存（Service Worker）" v={swActive ? '已启用' : window.isSecureContext ? '未启用（首次访问后生效）' : '不可用（非 HTTPS / localhost）'} />
          <KV k="安全上下文" v={window.isSecureContext ? '是（HTTPS 或 localhost）' : '否（加密备份与离线缓存不可用）'} />
          <KV k="项目版本" v={`SoundArchive ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'}`} />
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => navigate('settings')} icon="gear">
            切换存储模式
          </Button>
          <Button variant="danger" icon="trash" onClick={() => setConfirm(true)} data-testid="clear-all">
            清除全部本地数据
          </Button>
        </div>
      </section>

      {m ? (
        <>
          {m.dataset.imports.map((rep, i) => (
            <ImportCard key={i} rep={rep} index={i} total={m.dataset.imports.length} />
          ))}
          <section className="border-t border-line pt-6" data-testid="dataset-summary">
            <SectionTitle title={<span className="text-[21px]">当前档案</span>} />
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-[14px] sm:grid-cols-2">
              <KV k="耳机记录（去重后）" v={fmtInt(m.dataset.table.count)} />
              <KV k="原始设备 / 设备档案" v={`${m.dataset.devices.length} / ${m.profiles.length}`} />
              <KV k="未识别设备档案" v={String(m.profiles.filter((p) => p.modelId === 'unknown').length)} />
              <KV k="数据覆盖范围" v={`${fmtDay(m.firstDay)} – ${fmtDay(m.lastDay)}`} />
              <KV k="跨设备重叠时长" v={fmtDuration(m.cube.overlapAcrossDevicesSecs)} />
              <KV k="耳机音频暴露事件" v={String(m.dataset.events.length)} />
              <KV k="数据来源" v={m.dataset.isDemo ? '合成演示数据' : `${m.dataset.sources.length} 个来源`} />
            </dl>
          </section>

          <section className="border-t border-line pt-6">
            <SectionTitle title={<span className="text-[21px]">脱敏数据样例</span>} subtitle="均匀抽取的 12 条记录。默认以「第 N 天」与设备代号显示。" right={<Toggle checked={showReal} onChange={setShowReal} label={<span className="text-[13px]">显示真实信息</span>} />} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-[13px] tnum" data-testid="sample-table">
                <thead className="text-fg2">
                  <tr>
                    {['日期', '开始时刻', '时长', '分贝', '设备'].map((h) => (
                      <th key={h} className="pb-2 pr-4 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sample.map((s) => (
                    <tr key={s.i} className="border-t border-line">
                      <td className="py-1.5 pr-4">{showReal ? fmtDay(s.realDay) : `第 ${s.dayIdx} 天`}</td>
                      <td className="pr-4">{showReal ? fmtTimeOfDay(s.start, s.tz) : `${new Date(s.start + s.tz * 60000).getUTCHours()}:xx`}</td>
                      <td className="pr-4">{fmtDuration(s.dur).replace('不到 1 分钟', `${Math.round(s.dur)} 秒`)}</td>
                      <td className="pr-4">{Number.isFinite(s.db) ? s.db.toFixed(showReal ? 2 : 0) : '无效'}</td>
                      <td className="pr-4">{showReal ? s.realDev : s.dev}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <section className="border-t border-line pt-6 text-[14px] text-fg2">尚未导入数据。导入后这里会显示文件大小、有效记录、被忽略记录、重复记录等详细统计。</section>
      )}

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[21px]">统计规则</span>} subtitle="所有数字都按以下规则在本机计算，详见 docs/DATA_RULES.md" />
        <dl className="space-y-3">
          {RULES.map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-[var(--fill)] p-3.5">
              <dt className="text-[14px] font-semibold">{k}</dt>
              <dd className="mt-1 text-[13px] leading-relaxed text-fg2">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[21px]">数据的局限</span>} />
        <ul className="space-y-2.5">
          {LIMITS.map((l) => (
            <li key={l} className="flex gap-2.5 text-[14px] leading-relaxed text-fg2">
              <span className="mt-0.5 shrink-0 text-[#d99400]">
                <Icon name="info" size={16} />
              </span>
              {l}
            </li>
          ))}
        </ul>
        <Note className="mt-4">无法通过数据验证的指标会被隐藏、标注为「估算」，或交由你手动填写（例如购买价格、型号）。</Note>
      </section>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="清除全部本地数据？" labelledBy="clear-title">
        <p className="text-[15px] text-fg2">将删除：当前页面中的所有分析结果、IndexedDB 本地档案、设备命名与购买信息、主题设置。此操作无法撤销。如需保留，请先在「分享与导出」中导出备份。</p>
        <div className="mt-3">
          <Toggle checked={alsoCache} onChange={setAlsoCache} label="同时移除离线缓存" description="离线缓存只包含应用程序文件，不包含你的数据。" />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>取消</Button>
          <Button
            variant="danger"
            data-testid="confirm-clear"
            onClick={async () => {
              setConfirm(false);
              await clearAll({ offlineCache: alsoCache });
              navigate('');
            }}
          >
            全部清除
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line pb-2">
      <dt className="text-fg2">{k}</dt>
      <dd className="text-right font-medium tnum">{v}</dd>
    </div>
  );
}

function ImportCard({ rep, index, total }: { rep: ImportReport; index: number; total: number }) {
  const valid = rep.headphoneRecords - rep.invalidRecords - rep.zeroDuration - rep.duplicateRecords;
  const metaKeys = Object.entries(rep.metadataKeys).sort((a, b) => b[1] - a[1]);
  return (
    <section className="border-t border-line pt-6" data-testid="import-report">
      <SectionTitle title={<span className="text-[21px]">导入记录 {total > 1 ? `#${index + 1}` : ''}</span>} subtitle={rep.fileKind === 'demo' ? '合成演示数据' : rep.fileName} />
      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-[14px] sm:grid-cols-2">
        <KV k="文件类型" v={{ zip: 'ZIP 压缩包', xml: 'XML', csv: 'CSV', backup: '备份', demo: '演示' }[rep.fileKind]} />
        <KV k="文件大小" v={fmtBytes(rep.fileSize)} />
        {rep.entryName && <KV k="压缩包内文件" v={<span className="break-all">{rep.entryName}</span>} />}
        <KV k="扫描的 XML 数据量" v={fmtBytes(rep.bytesScanned)} />
        <KV k="处理用时" v={`${(rep.durationMs / 1000).toFixed(1)} 秒`} />
        {rep.exportDate && <KV k="导出时间" v={rep.exportDate.slice(0, 19)} />}
        <KV k="扫描的全部记录" v={fmtInt(rep.totalRecordElements)} />
        <KV k="被忽略的非耳机记录" v={fmtInt(rep.ignoredOtherRecords)} />
        <KV k="耳机相关记录" v={fmtInt(rep.headphoneRecords)} />
        <KV k="有效耳机记录" v={fmtInt(Math.max(0, valid))} />
        <KV k="重复记录（已去除）" v={fmtInt(rep.duplicateRecords)} />
        <KV k="无效记录（已忽略）" v={fmtInt(rep.invalidRecords)} />
        <KV k="零时长记录" v={fmtInt(rep.zeroDuration)} />
        <KV k="无效分贝值（时长保留）" v={fmtInt(rep.invalidValues)} />
        <KV k="重叠记录（已合并）" v={fmtInt(rep.overlapMerged)} />
        <KV k="缺少设备字段的记录" v={fmtInt(rep.unknownDeviceRecords)} />
        <KV k="音频暴露事件" v={fmtInt(rep.exposureEvents)} />
        <KV k="单位" v={Object.keys(rep.units).join('、') || '—'} />
      </dl>
      {metaKeys.length > 0 && (
        <div className="mt-4 text-[13px] text-fg2">
          元数据字段（仅统计字段名，值已丢弃）：{metaKeys.map(([k, n]) => `${k} ×${n}`).join('，')}
        </div>
      )}
      {(rep.truncated || rep.warnings.length > 0) && (
        <Note tone="warn" className="mt-4">
          {rep.truncated && <div>文件在结尾处被截断：已保留截断前的完整记录。</div>}
          {rep.warnings.includes('NO_HEADPHONE_RECORDS') && <div>没有找到任何耳机音频暴露记录。</div>}
          {rep.warnings.filter((w) => w.startsWith('CSV_NO_OFFSET')).map((w) => (
            <div key={w}>有 {w.split(':')[1]} 行时间没有时区偏移，已按浏览器当前时区解释。</div>
          ))}
        </Note>
      )}
    </section>
  );
}
