import { lazy, Suspense, useState } from 'react';
import { useModel, useRange } from '../store/model';
import { navigate } from '../lib/router';
import { Segmented } from '../ui/primitives';
import { useIsDark } from '../lib/hooks';
import { resolveColor } from '../lib/palette';

const Trends = lazy(() => import('./analysis/Trends'));
const CalendarTab = lazy(() => import('./analysis/CalendarTab'));
const Habits = lazy(() => import('./analysis/Habits'));
const Compare = lazy(() => import('./analysis/Compare'));
const Exposure = lazy(() => import('./analysis/Exposure'));

const TABS = [
  { value: 'trends', label: '趋势' },
  { value: 'calendar', label: '日历' },
  { value: 'habits', label: '习惯' },
  { value: 'compare', label: '对比' },
  { value: 'exposure', label: '音量与听力' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export default function Analysis({ tab }: { tab?: string }) {
  const m = useModel();
  const r = useRange();
  const dark = useIsDark();
  const current: Tab = (TABS.find((t) => t.value === tab)?.value ?? 'trends') as Tab;
  const [row, setRow] = useState<number | null>(null);
  if (!m || !r) return null;
  const U = m.U;
  const sel = row ?? U;
  const deviceFilter = current !== 'compare' && (
    <div className="no-scrollbar -mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1">
      {[U, ...m.activeProfiles].map((i) => {
        const p = i === U ? null : m.profiles[i];
        const active = sel === i;
        return (
          <button
            key={i}
            onClick={() => setRow(i)}
            aria-pressed={active}
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors ${active ? 'bg-[var(--card-strong)] text-fg shadow-sm ring-1 ring-[var(--hairline)]' : 'bg-[var(--fill)] text-fg2 hover:text-fg'}`}
          >
            {p && <span className="h-2 w-2 rounded-full" style={{ background: resolveColor(p.color, dark) }} />}
            {p ? p.name : '全部耳机'}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
        <Segmented label="分析类型" value={current} onChange={(v) => navigate(`analysis/${v}`, { replace: true })} options={TABS.map((t) => ({ value: t.value, label: t.label }))} />
      </div>
      {deviceFilter}
      <Suspense fallback={<div className="shimmer h-80 rounded-[28px]" />}>
        {current === 'trends' && <Trends row={sel} />}
        {current === 'calendar' && <CalendarTab row={sel} />}
        {current === 'habits' && <Habits row={sel} />}
        {current === 'compare' && <Compare />}
        {current === 'exposure' && <Exposure row={sel} />}
      </Suspense>
    </div>
  );
}
