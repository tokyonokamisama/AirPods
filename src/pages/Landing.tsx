import { motion } from 'motion/react';
import { useState, type DragEvent } from 'react';
import { useApp } from '../store/app';
import { DeviceArt } from '../ui/DeviceArt';
import { Icon } from '../ui/Icon';
import { Button, Card, Reveal, cx } from '../ui/primitives';
import { navigate } from '../lib/router';
import { ExportSteps } from './Guide';

const ACCEPT = '.zip,.xml,.csv,.soundarchive,.json,application/zip,text/xml,application/xml,text/csv,application/json';

export function Landing() {
  const importFile = useApp((s) => s.importFile);
  const importDemo = useApp((s) => s.importDemo);
  const [drag, setDrag] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void importFile(f);
  };

  return (
    <div
      className="relative z-10"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
      style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
    >
      {drag && (
        <div className="pointer-events-none fixed inset-4 z-50 grid place-items-center rounded-[36px] border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)] text-[20px] font-semibold">
          松开即可在本地解析
        </div>
      )}

      {/* HERO */}
      <section className="mx-auto flex min-h-[100dvh] max-w-[1180px] flex-col items-center justify-center px-5 pb-16 pt-14 text-center">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} className="mb-5 inline-flex items-center gap-2 rounded-full bg-[var(--fill)] px-3.5 py-1.5 text-[13px] text-fg2">
          <Icon name="lock" size={14} /> 完全本地 · 离线可用 · 无需账号
        </motion.div>
        <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.05, ease: [0.22, 1, 0.36, 1] }} className="hero-num gradient-text text-[64px] sm:text-[104px] lg:text-[128px]">
          SoundArchive
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.25 }} className="mt-3 text-[15px] font-medium uppercase tracking-[0.35em] text-fg3">
          Every hour has a sound.
        </motion.p>
        <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.35 }} className="mt-6 max-w-2xl text-[20px] leading-relaxed text-fg2 sm:text-[24px]">
          那些戴着耳机度过的日子，都值得被记录。
        </motion.p>

        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }} className="relative my-8 flex items-end justify-center gap-2 sm:my-12">
          <DeviceArt modelId="airpods-pro-2" size={150} float className="-mr-6 hidden sm:block" />
          <DeviceArt modelId="airpods-max" maxColor="blue" size={250} float />
          <DeviceArt modelId="airpods-3" size={150} float className="-ml-6 hidden sm:block" />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.5 }} className="flex flex-col items-center gap-3 sm:flex-row">
          <label className="inline-flex h-14 cursor-pointer items-center gap-2 rounded-full bg-accent px-8 text-[17px] font-semibold text-white shadow-[0_14px_40px_-12px_var(--accent)] transition-transform active:scale-[0.97]">
            <Icon name="upload" size={20} />
            导入健康数据
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              data-testid="landing-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void importFile(f);
              }}
            />
          </label>
          <Button size="lg" icon="play" onClick={() => void importDemo()} data-testid="demo-button">
            查看模拟演示
          </Button>
        </motion.div>
        <p className="mt-4 text-[13px] text-fg3">支持 export.zip · export.xml · .soundarchive 备份 · 耳机数据 CSV　|　也可以直接把文件拖到这里</p>
        <button onClick={() => document.getElementById('how')?.scrollIntoView({ behavior: 'smooth' })} className="mt-10 animate-bounce text-fg3" aria-label="向下查看说明">
          <Icon name="chevronDown" size={26} />
        </button>
      </section>

      {/* PRIVACY */}
      <section className="mx-auto max-w-[1180px] px-5 py-16">
        <Reveal>
          <h2 className="text-center text-[34px] font-bold tracking-tight sm:text-[48px]">你的健康数据，只属于你。</h2>
          <p className="mx-auto mt-4 max-w-2xl text-center text-[17px] text-fg2">SoundArchive 是一个纯静态网页。解析、统计、生成报告，全部在你的浏览器里完成。没有服务器可以接收你的数据——因为根本没有服务器。</p>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: 'cpu', t: '只在本机处理', d: '文件在 Web Worker 中流式解析，从不上传。原始健康数据只存在于解析过程的内存中。' },
            { icon: 'wifiOff', t: '零网络请求', d: '严格的内容安全策略禁止页面建立任何网络连接。没有统计、追踪、广告或遥测。' },
            { icon: 'lock', t: '无需账号', d: '不需要注册、登录或 Apple ID。没有云数据库，也没有 API Key。' },
            { icon: 'database', t: '由你决定是否保存', d: '默认临时模式，关闭页面即清空。开启本地档案后才保存耳机分析结果，可一键清除。' },
          ].map((x, i) => (
            <Reveal key={x.t} delay={i * 0.06}>
              <Card className="h-full p-6">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--accent-soft)] text-accent">
                  <Icon name={x.icon} size={22} />
                </span>
                <h3 className="mt-4 text-[18px] font-semibold">{x.t}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-fg2">{x.d}</p>
              </Card>
            </Reveal>
          ))}
        </div>
      </section>

      {/* HOW TO EXPORT */}
      <section id="how" className="mx-auto max-w-[1180px] px-5 py-16">
        <Reveal>
          <h2 className="text-center text-[34px] font-bold tracking-tight sm:text-[48px]">三分钟，导出你的聆听记录。</h2>
          <p className="mx-auto mt-4 max-w-2xl text-center text-[17px] text-fg2">Apple「健康」App 会记录耳机的音频暴露数据。按以下步骤导出完整的健康数据压缩包，无需解压，直接选择即可。</p>
        </Reveal>
        <div className="mt-12">
          <ExportSteps />
        </div>
      </section>

      {/* OFFLINE */}
      <section className="mx-auto max-w-[1180px] px-5 py-16">
        <Reveal>
          <h2 className="text-center text-[30px] font-bold tracking-tight sm:text-[40px]">断网，也能用。</h2>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { t: 'HTTPS 部署 / 主屏幕 App', d: '通过 GitHub Pages 等 HTTPS 地址访问一次后，所有资源会被缓存。之后在 iPhone Safari 中「添加到主屏幕」，断网也能打开。' },
            { t: '本地静态服务', d: '在 Windows / macOS 上运行项目自带的启动脚本，用 http://localhost 访问。localhost 属于安全上下文，同样支持离线缓存。' },
            { t: '局域网访问', d: '用 http://192.168.x.x 在 iPad 上访问时，浏览器不允许非 HTTPS 页面使用离线缓存和加密备份，但解析与统计功能完全可用。' },
          ].map((x, i) => (
            <Reveal key={x.t} delay={i * 0.06}>
              <Card className="h-full p-6">
                <h3 className="text-[17px] font-semibold">{x.t}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-fg2">{x.d}</p>
              </Card>
            </Reveal>
          ))}
        </div>
        <p className="mt-6 text-center text-[13px] text-fg3">注意：iOS Safari 无法通过直接打开本地 HTML 文件来运行本应用（模块脚本与 Web Worker 受限），请使用以上任一方式。</p>
      </section>

      <footer className="mx-auto max-w-[1180px] px-5 pb-16 pt-6 text-center text-[12px] leading-relaxed text-fg3">
        <div className="flex flex-wrap justify-center gap-4">
          <button className="hover:text-fg" onClick={() => navigate('guide')}>
            使用指南
          </button>
          <button className="hover:text-fg" onClick={() => navigate('privacy')}>
            隐私与数据说明
          </button>
          <button className="hover:text-fg" onClick={() => navigate('settings')}>
            设置
          </button>
        </div>
        <p className="mt-4">
          健康 App 记录的是「耳机音频暴露」样本，并非蓝牙连接或佩戴时长；本应用中的时长均为「累计记录聆听时长」。音频暴露统计不能用于医学诊断。
          <br />
          SoundArchive 是独立的开源项目，与 Apple Inc. 无任何关联。AirPods、Apple Health 等为其各自所有者的商标。AirPods 产品图片来自 Apple 官网，版权归 Apple Inc. 所有；其他耳机为示意图。
        </p>
      </footer>
      <div className={cx('h-2')} />
    </div>
  );
}
