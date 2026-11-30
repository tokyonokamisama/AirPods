import { navigate } from '../lib/router';
import { Icon } from '../ui/Icon';

const ITEMS = [
  { id: 'achievements', icon: 'medal', t: '聆听成就', d: '里程碑与纪念徽章' },
  { id: 'share', icon: 'share', t: '分享与导出', d: '分享卡片、PDF 报告、CSV、备份' },
  { id: 'lyrics', icon: 'music', t: '流动歌词', d: '把喜欢的几句歌词放进舞台背景' },
  { id: 'privacy', icon: 'shield', t: '数据与隐私中心', d: '导入统计、计算规则、存储与清除' },
  { id: 'settings', icon: 'gear', t: '设置', d: '主题、外观、动画、存储模式' },
  { id: 'guide', icon: 'book', t: '使用指南', d: '如何导出健康数据，CSV 格式' },
];

export default function More() {
  return (
    <div className="divide-y divide-[var(--hairline)] border-y border-line">
      {ITEMS.map((i) => (
        <button key={i.id} onClick={() => navigate(i.id)} className="flex w-full items-center gap-4 px-1 py-5 text-left transition-colors hover:bg-[var(--fill)]">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-accent">
            <Icon name={i.icon} size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[18px] font-semibold tracking-tight">{i.t}</span>
            <span className="block text-[13px] text-fg3">{i.d}</span>
          </span>
          <Icon name="chevronRight" size={18} className="text-fg3" />
        </button>
      ))}
    </div>
  );
}
