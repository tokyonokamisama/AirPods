import { useState, type ReactNode } from 'react';
import { cx } from './primitives';
import { Icon } from './Icon';

export interface TableData {
  columns: string[];
  rows: (string | number)[][];
}

/**
 * A chart section on the page background (no card): hairline on top, large title, optional
 * controls, and a "表格" toggle — values are never tooltip-only.
 */
export function ChartCard({ title, subtitle, controls, table, children, className, legend }: { title: ReactNode; subtitle?: ReactNode; controls?: ReactNode; table?: TableData; children: ReactNode; className?: string; legend?: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className={cx('min-w-0 border-t border-line pt-6', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-[20px] font-bold tracking-[-0.02em] sm:text-[24px]">{title}</h3>
          {subtitle && <p className="mt-1 text-[13px] text-fg3">{subtitle}</p>}
        </div>
        {table && (
          <button onClick={() => setShowTable((v) => !v)} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--fill)] px-3 text-[12px] font-medium text-fg2 hover:text-fg" aria-pressed={showTable}>
            <Icon name={showTable ? 'chart' : 'grid'} size={14} />
            {showTable ? '图表' : '表格'}
          </button>
        )}
      </div>
      {controls && <div className="mb-4 flex flex-wrap items-center gap-2">{controls}</div>}
      {legend && !showTable && <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-fg2">{legend}</div>}
      {showTable && table ? (
        <div className="max-h-[360px] overflow-auto rounded-2xl border border-line">
          <table className="w-full text-left text-[13px] tnum">
            <thead className="sticky top-0 bg-[var(--card-strong)] backdrop-blur">
              <tr>
                {table.columns.map((c) => (
                  <th key={c} className="px-3 py-2 font-medium text-fg2">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  {r.map((v, j) => (
                    <td key={j} className="px-3 py-1.5">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

export function LegendItem({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={line ? 'h-[2px] w-4 rounded' : 'h-2.5 w-2.5 rounded-[3px]'} style={{ background: color }} />
      {label}
    </span>
  );
}
