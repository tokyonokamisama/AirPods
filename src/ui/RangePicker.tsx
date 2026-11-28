import { useState } from 'react';
import { useApp, type RangeKind } from '../store/app';
import { useModel, useRange } from '../store/model';
import { dayParts, dayToISO, isoToDay } from '../engine/dates';
import { Button, Sheet, cx } from './primitives';
import { Icon } from './Icon';

const PRESETS: { kind: RangeKind; label: string }[] = [
  { kind: 'all', label: '全部' },
  { kind: '365', label: '一年' },
  { kind: '180', label: '180天' },
  { kind: '90', label: '90天' },
  { kind: '30', label: '30天' },
  { kind: '7', label: '7天' },
];

export function RangePicker({ className }: { className?: string }) {
  const range = useApp((s) => s.range);
  const setRange = useApp((s) => s.setRange);
  const m = useModel();
  const r = useRange();
  const [open, setOpen] = useState(false);
  if (!m || !r) return null;
  const special = range.kind === 'custom' || range.kind === 'year' || range.kind === 'month';
  return (
    <div className={cx('flex flex-wrap items-center gap-2', className)}>
      <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto rounded-full bg-[var(--fill)] p-1" role="tablist" aria-label="时间范围">
        {PRESETS.map((p) => (
          <button
            key={p.kind}
            role="tab"
            aria-selected={range.kind === p.kind}
            onClick={() => setRange({ kind: p.kind })}
            className={cx('h-8 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors', range.kind === p.kind ? 'bg-[var(--card-strong)] text-fg shadow-sm' : 'text-fg2 hover:text-fg')}
          >
            {p.label}
          </button>
        ))}
        <button
          role="tab"
          aria-selected={special}
          onClick={() => setOpen(true)}
          className={cx('flex h-8 shrink-0 items-center gap-1 rounded-full px-3.5 text-[13px] font-medium', special ? 'bg-[var(--card-strong)] text-fg shadow-sm' : 'text-fg2 hover:text-fg')}
        >
          <Icon name="calendar" size={14} />
          {special ? r.label : '自定义'}
        </button>
      </div>
      <span className="text-[12px] text-fg3">
        {r.label}
        {r.anchorNote ? ` · ${r.anchorNote}` : ''}
      </span>
      <RangeSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function RangeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const m = useModel();
  const setRange = useApp((s) => s.setRange);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const lastYear = m?.years[m.years.length - 1] ?? new Date().getFullYear();
  const [year, setYear] = useState(lastYear);
  if (!m) return null;
  const years = m.years;
  return (
    <Sheet open={open} onClose={onClose} title="选择时间范围" labelledBy="range-title">
      <div className="space-y-6">
        <div>
          <div className="mb-2 text-[13px] text-fg2">自然年</div>
          <div className="flex flex-wrap gap-2">
            {years.map((y) => (
              <Button
                key={y}
                size="sm"
                onClick={() => {
                  setRange({ kind: 'year', year: y });
                  onClose();
                }}
              >
                {y}
              </Button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2 text-[13px] text-fg2">
            指定月份
            <select className="field !w-auto !py-1" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="年份">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y} 年
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((mo) => (
              <Button
                key={mo}
                size="sm"
                onClick={() => {
                  setRange({ kind: 'month', year, month: mo });
                  onClose();
                }}
              >
                {mo}月
              </Button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-[13px] text-fg2">
            自定义区间（数据范围 {dayToISO(m.firstDay)} — {dayToISO(m.lastDay)}）
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className="field !w-auto" value={from || dayToISO(Math.max(m.firstDay, m.lastDay - 29))} min={dayToISO(m.firstDay)} max={dayToISO(m.lastDay)} onChange={(e) => setFrom(e.target.value)} aria-label="开始日期" />
            <span className="text-fg3">至</span>
            <input type="date" className="field !w-auto" value={to || dayToISO(m.lastDay)} min={dayToISO(m.firstDay)} max={dayToISO(m.lastDay)} onChange={(e) => setTo(e.target.value)} aria-label="结束日期" />
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const f = isoToDay(from || dayToISO(Math.max(m.firstDay, m.lastDay - 29)));
                const t = isoToDay(to || dayToISO(m.lastDay));
                if (Number.isFinite(f) && Number.isFinite(t)) setRange({ kind: 'custom', from: f, to: t });
                onClose();
              }}
            >
              应用
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-fg3">
            日期按记录自身的本地时间（UTC 偏移）计算。当前数据最后一天：{dayParts(m.lastDay).y} 年 {dayParts(m.lastDay).m} 月 {dayParts(m.lastDay).d} 日。
          </p>
        </div>
      </div>
    </Sheet>
  );
}
