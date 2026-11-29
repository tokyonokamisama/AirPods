import { useApp } from '../store/app';
import { THEMES, THEME_BY_ID, type Appearance, type MotionLevel } from '../lib/themes';
import { StageHero } from '../ui/Stage';
import { motion } from 'motion/react';
import { Button, Note, SectionTitle, Segmented, cx } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { navigate } from '../lib/router';

export default function Settings() {
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const hasData = useApp((s) => !!s.dataset);
  const dark = typeof document !== 'undefined' && document.documentElement.dataset.scheme === 'dark';

  return (
    <div className="space-y-12 sm:space-y-16">
      <StageHero
        glow={prefs.accent ?? (dark ? THEME_BY_ID[prefs.theme].dark.accent : THEME_BY_ID[prefs.theme].light.accent)}
        data-testid="settings-stage"
        eyebrow="外观与主题"
        value={THEME_BY_ID[prefs.theme].name}
        unit={THEME_BY_ID[prefs.theme].subtitle}
        lead="主题会改变背景光、强调色和图表配色。耳机档案与总览顶部的舞台，始终跟随你耳机本身的颜色。"
        stats={[
          { v: { system: '跟随系统', light: '浅色', dark: '深色' }[prefs.appearance], l: '外观' },
          { v: { full: '完整', reduced: '减弱', off: '关闭' }[prefs.motion], l: '动画' },
          { v: `${Math.round(prefs.glass * 100)}%`, l: '背景不透明度' },
        ]}
        viz={
          <div className="relative mx-auto aspect-square w-full max-w-[300px]">
            {(dark ? THEME_BY_ID[prefs.theme].dark : THEME_BY_ID[prefs.theme].light).glow.map((g, i) => (
              <motion.div
                key={`${prefs.theme}-${i}`}
                className="absolute rounded-full blur-2xl"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 0.9, scale: 1 }}
                transition={{ duration: 0.8, delay: i * 0.1 }}
                style={{ background: g, width: '62%', height: '62%', left: ['4%', '34%', '18%'][i], top: ['6%', '20%', '36%'][i] }}
              />
            ))}
            <div className="absolute inset-[30%] rounded-full" style={{ background: 'var(--glow)', boxShadow: '0 0 60px var(--glow)' }} />
          </div>
        }
      />
      <section className="border-t border-line pt-6">
        <SectionTitle title={<span className="text-[21px]">主题</span>} subtitle="Adaptive 会根据你最常使用的耳机颜色（或 AirPods Max 机身配色）生成主题" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label="主题">
          {THEMES.map((t) => {
            const v = dark ? t.dark : t.light;
            const active = prefs.theme === t.id;
            return (
              <button key={t.id} role="radio" aria-checked={active} onClick={() => setPrefs({ theme: t.id })} className={cx('overflow-hidden rounded-[20px] text-left transition-transform hover:-translate-y-0.5', active ? 'ring-2 ring-[var(--accent)]' : 'ring-1 ring-[var(--hairline)]')} data-testid={`theme-${t.id}`}>
                <div className="relative h-20" style={{ background: `radial-gradient(circle at 25% 30%, ${v.glow[0]}, transparent 60%), radial-gradient(circle at 80% 60%, ${v.glow[1]}, transparent 60%), radial-gradient(circle at 40% 100%, ${v.glow[2]}, transparent 60%), ${v.bg0}` }}>
                  <span className="absolute bottom-2 right-2 h-4 w-4 rounded-full" style={{ background: v.accent }} />
                  {t.id === 'adaptive' && <span className="absolute left-2 top-2 rounded-full bg-black/30 px-2 py-0.5 text-[10px] text-white">自动</span>}
                </div>
                <div className="bg-[var(--fill)] px-3 py-2">
                  <div className="text-[14px] font-semibold">{t.name}</div>
                  <div className="text-[12px] text-fg3">{t.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-6 border-t border-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[16px] font-semibold">外观</div>
            <div className="text-[13px] text-fg3">浅色、深色或跟随系统</div>
          </div>
          <Segmented label="外观" value={prefs.appearance} onChange={(v: Appearance) => setPrefs({ appearance: v })} options={[{ value: 'system', label: '跟随系统' }, { value: 'light', label: '浅色' }, { value: 'dark', label: '深色' }]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[16px] font-semibold">强调色</div>
            <div className="text-[13px] text-fg3">按钮、图表与高亮使用的颜色</div>
          </div>
          <div className="flex items-center gap-2">
            <input type="color" value={prefs.accent ?? '#4c8dff'} onChange={(e) => setPrefs({ accent: e.target.value })} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-transparent" aria-label="自定义强调色" />
            <Button size="sm" variant="ghost" onClick={() => setPrefs({ accent: null })} disabled={!prefs.accent}>
              使用主题默认
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[16px] font-semibold">背景透明度</div>
            <div className="text-[13px] text-fg3">玻璃卡片的不透明程度</div>
          </div>
          <input type="range" min={0.35} max={0.95} step={0.05} value={prefs.glass} onChange={(e) => setPrefs({ glass: Number(e.target.value) })} className="w-48 accent-[var(--accent)]" aria-label="背景透明度" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[16px] font-semibold">动画强度</div>
            <div className="text-[13px] text-fg3">系统开启「减弱动态效果」时会自动减少动画</div>
          </div>
          <Segmented label="动画强度" value={prefs.motion} onChange={(v: MotionLevel) => setPrefs({ motion: v })} options={[{ value: 'full', label: '完整' }, { value: 'reduced', label: '减弱' }, { value: 'off', label: '关闭' }]} />
        </div>
      </section>

      <section className="border-t border-line pt-6" data-testid="storage-settings">
        <SectionTitle title={<span className="text-[21px]">存储模式</span>} />
        <div className="grid gap-3 sm:grid-cols-2">
          <ModeCard active={mode === 'temporary'} icon="eyeOff" title="临时模式（默认）" desc="只在当前页面会话内处理数据。不主动持久化健康数据，关闭或刷新页面后分析档案即消失。" onClick={() => void setMode('temporary')} testid="mode-temporary" />
          <ModeCard active={mode === 'archive'} icon="database" title="本地档案模式" desc="把必要的耳机分析结果（耳机记录、设备档案、购买信息）保存在本机 IndexedDB 中，下次打开直接查看，支持增量导入与去重。不保存无关的原始健康数据。" onClick={() => void setMode('archive')} testid="mode-archive" />
        </div>
        <Note className="mt-4">
          浏览器本地存储可能因为系统清理（例如 Safari 对长期未访问的网站）、隐私浏览模式或存储配额限制而丢失，请定期在「分享与导出」中导出 .soundarchive 备份。{!hasData && ' 当前尚未导入数据。'}
        </Note>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon="shield" onClick={() => navigate('privacy')}>
            数据与隐私中心
          </Button>
          {hasData && (
            <Button icon="download" onClick={() => navigate('share')}>
              导出备份
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function ModeCard({ active, icon, title, desc, onClick, testid }: { active: boolean; icon: string; title: string; desc: string; onClick: () => void; testid: string }) {
  return (
    <button onClick={onClick} aria-pressed={active} data-testid={testid} className={cx('flex gap-3 rounded-[20px] p-4 text-left transition-colors', active ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]' : 'bg-[var(--fill)] hover:bg-[var(--fill-strong)]')}>
      <span className={active ? 'text-accent' : 'text-fg2'}>
        <Icon name={icon} size={22} />
      </span>
      <span>
        <span className="flex items-center gap-2 text-[15px] font-semibold">
          {title}
          {active && <Icon name="check" size={16} className="text-accent" />}
        </span>
        <span className="mt-1 block text-[13px] leading-relaxed text-fg2">{desc}</span>
      </span>
    </button>
  );
}
