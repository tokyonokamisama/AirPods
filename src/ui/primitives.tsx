import { motion, AnimatePresence } from 'motion/react';
import { useEffect, useId, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { Icon } from './Icon';

export function cx(...a: (string | false | null | undefined)[]) {
  return a.filter(Boolean).join(' ');
}

export function Card({ children, className, strong, as: As = 'section', ...rest }: { children: ReactNode; className?: string; strong?: boolean; as?: 'section' | 'div' | 'article' } & Record<string, unknown>) {
  return (
    <As className={cx(strong ? 'glass-strong' : 'glass', 'rounded-[28px]', className)} {...rest}>
      {children}
    </As>
  );
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; icon?: string };

export function Button({ variant = 'secondary', size = 'md', icon, className, children, ...rest }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-[transform,background,opacity] duration-200 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none select-none whitespace-nowrap';
  const sizes = { sm: 'h-8 px-3.5 text-[13px]', md: 'h-11 px-5 text-[15px]', lg: 'h-14 px-7 text-[17px]' };
  const variants = {
    primary: 'bg-accent text-white shadow-[0_10px_30px_-10px_var(--accent)] hover:brightness-110',
    secondary: 'bg-[var(--fill-strong)] text-fg hover:bg-[var(--fill)]',
    ghost: 'text-fg2 hover:text-fg hover:bg-[var(--fill)]',
    danger: 'bg-[#ff3b30] text-white hover:brightness-110',
  };
  return (
    <button type="button" className={cx(base, sizes[size], variants[variant], className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : size === 'sm' ? 15 : 18} />}
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = 'md', label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; size?: 'sm' | 'md'; label?: string }) {
  const id = useId();
  return (
    <div role="tablist" aria-label={label} className={cx('relative inline-flex rounded-full bg-[var(--fill)] p-1', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(o.value)}
            className={cx('relative z-10 rounded-full font-medium transition-colors', size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-9 px-4 text-[14px]', active ? 'text-fg' : 'text-fg2 hover:text-fg')}
          >
            {active && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 -z-10 rounded-full bg-[var(--card-strong)] shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Stat({ label, value, unit, sub, icon, accent, className, estimate }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; icon?: string; accent?: string; className?: string; estimate?: boolean }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex items-center gap-1.5 text-[13px] text-fg2">
        {icon && (
          <span style={{ color: accent ?? 'var(--accent)' }}>
            <Icon name={icon} size={15} />
          </span>
        )}
        <span className="truncate">{label}</span>
        {estimate && <span className="rounded bg-[var(--fill)] px-1 text-[10px] text-fg3">估算</span>}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-[26px] font-semibold tracking-tight sm:text-[30px]">{value}</span>
        {unit && <span className="text-[14px] text-fg2">{unit}</span>}
      </div>
      {sub && <div className="text-[12px] leading-snug text-fg3">{sub}</div>}
    </div>
  );
}

export function SectionTitle({ title, subtitle, right, className }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[22px] font-semibold tracking-tight sm:text-[26px]">{title}</h2>
        {subtitle && <p className="mt-1 text-[14px] text-fg2">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'good' | 'warn'; className?: string }) {
  const tones = {
    neutral: 'bg-[var(--fill)] text-fg2',
    accent: 'bg-[var(--accent-soft)] text-accent',
    good: 'bg-[rgba(10,172,35,0.14)] text-[#0aac23] dark:text-[#3ddc60]',
    warn: 'bg-[rgba(251,179,21,0.16)] text-[#a86f00] dark:text-[#fbb315]',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium', tones[tone], className)}>{children}</span>;
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex cursor-pointer items-center justify-between gap-4 py-2', disabled && 'opacity-50')}>
      <span className="min-w-0">
        <span className="block text-[15px]">{label}</span>
        {description && <span className="mt-0.5 block text-[12px] text-fg3">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors', checked ? 'bg-[#34c759]' : 'bg-[var(--fill-strong)]')}
      >
        <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cx('absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow', checked ? 'right-[2px]' : 'left-[2px]')} />
      </button>
    </label>
  );
}

export function Sheet({ open, onClose, children, title, wide, dismissable = true, labelledBy }: { open: boolean; onClose: () => void; children?: ReactNode; title?: ReactNode; wide?: boolean; dismissable?: boolean; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismissable && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    setTimeout(() => ref.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose, dismissable]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => dismissable && onClose()} />
          <motion.div
            ref={ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className={cx('glass-strong relative z-10 max-h-[92dvh] w-full overflow-y-auto rounded-t-[32px] p-6 outline-none sm:rounded-[32px]', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
            style={{ paddingBottom: 'calc(24px + var(--safe-bottom))' }}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          >
            {(title || dismissable) && (
              <div className="mb-4 flex items-start justify-between gap-4">
                <div id={labelledBy} className="text-[20px] font-semibold tracking-tight">
                  {title}
                </div>
                {dismissable && (
                  <button type="button" aria-label="关闭" onClick={onClose} className="-mr-2 -mt-1 rounded-full p-2 text-fg2 hover:bg-[var(--fill)]">
                    <Icon name="close" size={18} />
                  </button>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ProgressBar({ value, className }: { value: number | null; className?: string }) {
  if (value === null)
    return (
      <div className={cx('indeterminate h-1.5 rounded-full bg-[var(--fill-strong)]', className)} role="progressbar" aria-busy="true" aria-label="处理中（总量未知）" />
    );
  return (
    <div className={cx('h-1.5 overflow-hidden rounded-full bg-[var(--fill-strong)]', className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function EmptyState({ icon = 'info', title, children }: { icon?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--fill)] text-fg2">
        <Icon name={icon} size={22} />
      </span>
      <div className="text-[17px] font-semibold">{title}</div>
      {children && <div className="max-w-md text-[14px] text-fg2">{children}</div>}
    </div>
  );
}

export function Note({ children, tone = 'info', className }: { children: ReactNode; tone?: 'info' | 'warn'; className?: string }) {
  return (
    <div className={cx('flex gap-2.5 rounded-2xl p-3.5 text-[13px] leading-relaxed', tone === 'warn' ? 'bg-[rgba(251,179,21,0.12)] text-fg' : 'bg-[var(--fill)] text-fg2', className)}>
      <span className={cx('mt-[1px] shrink-0', tone === 'warn' ? 'text-[#d99400]' : 'text-accent')}>
        <Icon name={tone === 'warn' ? 'warn' : 'info'} size={16} />
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-fg2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-fg3">{hint}</span>}
    </label>
  );
}
