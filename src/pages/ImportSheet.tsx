import { useEffect, useState } from 'react';
import { useApp } from '../store/app';
import { ERROR_TEXT, memoryProfile } from '../lib/importClient';
import { Button, Note, ProgressBar, Sheet, cx } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { fmtBytes, fmtInt, fmtDuration } from '../lib/format';
import type { ImportStage } from '../engine/types';

const STAGES: { id: ImportStage | 'locate'; label: string }[] = [
  { id: 'reading', label: '读取文件' },
  { id: 'unzipping', label: '定位压缩包中的健康数据' },
  { id: 'scanning', label: '解压并流式扫描 XML' },
  { id: 'extracting', label: '提取耳机记录' },
  { id: 'devices', label: '识别设备' },
  { id: 'normalizing', label: '去重、合并重叠区间' },
  { id: 'done', label: '生成报告' },
];
const ORDER: ImportStage[] = ['reading', 'unzipping', 'scanning', 'extracting', 'devices', 'normalizing', 'stats', 'done'];

export function ImportSheet() {
  const ui = useApp((s) => s.importUi);
  const cancel = useApp((s) => s.cancelImport);
  const dismiss = useApp((s) => s.dismissImport);
  const resolve = useApp((s) => s.resolvePending);
  const importFile = useApp((s) => s.importFile);
  const submitPw = useApp((s) => s.submitBackupPassword);
  const hasData = useApp((s) => !!s.dataset);
  const [pw, setPw] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (ui.status !== 'running') return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [ui.status]);

  const open = ui.status !== 'idle' && !(ui.status === 'review' && !hasData);
  const p = ui.progress;
  const isZip = /\.zip$/i.test(ui.fileName);
  const stageIdx = p ? ORDER.indexOf(p.stage) : 0;
  const elapsed = (now - ui.startedAt) / 1000;
  const rate = p && elapsed > 0.5 ? p.bytesRead / elapsed : 0;

  return (
    <Sheet open={open} onClose={ui.status === 'running' ? cancel : dismiss} dismissable={ui.status !== 'running'} title={titleFor(ui.status)} labelledBy="import-title">
      {ui.status === 'running' && (
        <div className="space-y-5" data-testid="import-progress">
          <div className="truncate text-[14px] text-fg2">
            {ui.fileName} {ui.fileSize ? `· ${fmtBytes(ui.fileSize)}` : ''}
          </div>
          <ol className="space-y-2.5">
            {STAGES.filter((s) => isZip || s.id !== 'unzipping').map((s) => {
              const idx = ORDER.indexOf(s.id as ImportStage);
              const scanningCovers = s.id === 'extracting' && p?.stage === 'scanning';
              const state = !p ? (idx === 0 ? 'active' : 'todo') : idx < stageIdx && !scanningCovers ? 'done' : idx === stageIdx || scanningCovers ? 'active' : 'todo';
              return (
                <li key={s.id} className="flex items-center gap-3 text-[15px]">
                  <span className={cx('grid h-6 w-6 place-items-center rounded-full text-[12px]', state === 'done' ? 'bg-[#34c759] text-white' : state === 'active' ? 'bg-[var(--accent-soft)] text-accent' : 'bg-[var(--fill)] text-fg3')}>
                    {state === 'done' ? <Icon name="check" size={14} strokeWidth={2.4} /> : state === 'active' ? <span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> : null}
                  </span>
                  <span className={state === 'todo' ? 'text-fg3' : ''}>{s.label}</span>
                  {s.id === 'extracting' && p && p.headphoneRecords > 0 && <span className="ml-auto text-[13px] text-fg2 tnum">{fmtInt(p.headphoneRecords)} 条</span>}
                  {s.id === 'devices' && p && p.devicesFound > 0 && <span className="ml-auto text-[13px] text-fg2 tnum">{p.devicesFound} 个</span>}
                </li>
              );
            })}
          </ol>
          <div>
            <ProgressBar value={p?.stage === 'scanning' ? p.fraction : null} />
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[12px] text-fg3 tnum">
              <span>
                {p?.stage === 'scanning' && p.bytesTotal ? `已读取 ${fmtBytes(p.bytesRead)} / ${fmtBytes(p.bytesTotal)}${isZip ? '（压缩数据）' : ''}` : '该阶段总工作量未知'}
              </span>
              <span>{rate > 0 ? `${fmtBytes(rate)}/s · 已用 ${fmtDuration(elapsed).replace('不到 1 分钟', `${Math.round(elapsed)} 秒`)}` : ''}</span>
            </div>
            {p && (
              <div className="mt-1 text-[12px] text-fg3 tnum">
                {isZip && p.inflatedBytes > 0 && `已解压 ${fmtBytes(p.inflatedBytes)}${p.inflatedTotal ? ` / ${fmtBytes(p.inflatedTotal)}` : ''} · `}
                已扫描 {fmtInt(p.recordsSeen)} 条记录
              </div>
            )}
          </div>
          <Note>
            {ui.usingWorker ? '正在后台线程中处理，页面保持流畅。' : '当前浏览器不支持模块 Worker，正在主线程分块处理。'}
            文件不会被上传，处理完成后原始文件内容立即从内存释放。{memoryProfile().constrained ? ' 已启用移动设备低内存策略。' : ''}
          </Note>
          <div className="flex justify-end">
            <Button onClick={cancel} data-testid="cancel-import">
              取消
            </Button>
          </div>
        </div>
      )}

      {ui.status === 'review' && ui.pending && (
        <div className="space-y-5" data-testid="import-review">
          <p className="text-[15px] text-fg2">
            新文件中有 <b className="text-fg">{fmtInt(ui.pending.dataset.table.count)}</b> 条有效耳机记录、{ui.pending.dataset.devices.length} 个设备。你已经有一个档案，要怎样处理？
          </p>
          <div className="grid gap-3">
            <ChoiceButton icon="merge" title="合并并去重（推荐）" desc="把新数据并入现有档案。完全相同的记录只保留一条，重复导入不会让时长翻倍；你的设备命名和购买信息保持不变。" onClick={() => resolve('merge')} testid="merge" />
            <ChoiceButton icon="refresh" title="替换现有档案" desc="丢弃当前档案中的记录，只保留新文件的数据。" onClick={() => resolve('replace')} testid="replace" />
            <ChoiceButton icon="close" title="放弃这次导入" desc="不做任何更改。" onClick={() => resolve('discard')} testid="discard" />
          </div>
        </div>
      )}

      {ui.status === 'password' && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submitPw(pw);
          }}
        >
          <p className="text-[15px] text-fg2">这是一个加密的 SoundArchive 备份。密码只在本机用于解密（PBKDF2 + AES‑GCM），不会被保存。</p>
          <input type="password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="备份密码" autoFocus aria-label="备份密码" autoComplete="current-password" />
          {ui.error === 'BACKUP_PASSWORD' && <p className="text-[13px] text-[#ff453a]">密码不正确，请重试。</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={dismiss}>取消</Button>
            <Button variant="primary" type="submit" disabled={!pw}>
              解密并恢复
            </Button>
          </div>
        </form>
      )}

      {ui.status === 'error' && ui.error && (
        <div className="space-y-5" data-testid="import-error">
          <div className="flex gap-3">
            <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-2xl', ui.error === 'CANCELLED' ? 'bg-[var(--fill)] text-fg2' : 'bg-[rgba(255,69,58,0.14)] text-[#ff453a]')}>
              <Icon name={ui.error === 'CANCELLED' ? 'close' : 'warn'} size={20} />
            </span>
            <div>
              <div className="text-[17px] font-semibold">{ERROR_TEXT[ui.error].title}</div>
              <p className="mt-1 text-[14px] leading-relaxed text-fg2">{ERROR_TEXT[ui.error].hint}</p>
              <p className="mt-2 text-[12px] text-fg3">错误代码：{ui.error}（不包含任何健康记录内容）</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={dismiss}>关闭</Button>
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-accent px-5 text-[15px] font-medium text-white">
              <Icon name="upload" size={18} />
              重新选择文件
              <input
                type="file"
                className="sr-only"
                accept=".zip,.xml,.csv,.soundarchive,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void importFile(f);
                }}
              />
            </label>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function titleFor(s: string) {
  if (s === 'running') return '正在本地解析';
  if (s === 'review') return '导入完成';
  if (s === 'password') return '输入备份密码';
  return '无法完成导入';
}

function ChoiceButton({ icon, title, desc, onClick, testid }: { icon: string; title: string; desc: string; onClick: () => void; testid: string }) {
  return (
    <button onClick={onClick} data-testid={`choice-${testid}`} className="flex items-start gap-3 rounded-2xl bg-[var(--fill)] p-4 text-left transition-colors hover:bg-[var(--fill-strong)]">
      <span className="mt-0.5 text-accent">
        <Icon name={icon} size={20} />
      </span>
      <span>
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="mt-0.5 block text-[13px] text-fg2">{desc}</span>
      </span>
    </button>
  );
}
