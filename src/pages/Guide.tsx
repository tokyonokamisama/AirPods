import type { ReactNode } from 'react';
import { Card, Reveal, SectionTitle, Note } from '../ui/primitives';
import { Icon } from '../ui/Icon';

function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto h-[210px] w-[112px] rounded-[22px] border-[5px] border-[var(--fill-strong)] bg-[var(--surface)] p-2 shadow-inner">
      <div className="mx-auto mb-2 h-1.5 w-8 rounded-full bg-[var(--fill-strong)]" />
      <div className="flex h-[170px] flex-col gap-1.5 overflow-hidden text-[8px] text-fg2">{children}</div>
    </div>
  );
}
const Bar = ({ w = '100%', hi }: { w?: string; hi?: boolean }) => <div className={hi ? 'h-3 rounded bg-accent' : 'h-2.5 rounded bg-[var(--fill-strong)]'} style={{ width: w }} />;

const STEPS: { t: string; d: string; art: ReactNode }[] = [
  {
    t: '打开「健康」App',
    d: '在 iPhone 上打开系统自带的「健康」App。',
    art: (
      <Phone>
        <div className="mt-6 grid grid-cols-3 gap-2 px-1">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className={i === 4 ? 'aspect-square rounded-[6px] bg-white shadow' : 'aspect-square rounded-[6px] bg-[var(--fill-strong)]'}>
              {i === 4 && <div className="grid h-full place-items-center text-[14px] text-[#ff2d55]">♥</div>}
            </div>
          ))}
        </div>
      </Phone>
    ),
  },
  {
    t: '点击右上角头像',
    d: '在「摘要」页面右上角点击你的个人头像。',
    art: (
      <Phone>
        <div className="flex items-center justify-between">
          <b className="text-[10px] text-fg">摘要</b>
          <span className="h-5 w-5 rounded-full bg-accent ring-2 ring-[var(--accent-soft)]" />
        </div>
        <Bar />
        <Bar w="80%" />
        <Bar w="90%" />
      </Phone>
    ),
  },
  {
    t: '滑动到页面底部',
    d: '在个人资料页面中一直向下滑动。',
    art: (
      <Phone>
        <Bar w="60%" />
        <Bar />
        <Bar />
        <Bar w="70%" />
        <div className="mt-auto text-center text-[16px] text-fg3">↓</div>
      </Phone>
    ),
  },
  {
    t: '「导出所有健康数据」',
    d: '点击底部的「导出所有健康数据」，再点「导出」确认。数据较多时需要等待几分钟。',
    art: (
      <Phone>
        <Bar />
        <Bar w="80%" />
        <div className="mt-auto rounded bg-[var(--fill-strong)] p-1.5 text-center text-[8px] font-semibold text-accent">导出所有健康数据</div>
      </Phone>
    ),
  },
  {
    t: '存储到「文件」',
    d: '在弹出的共享菜单中选择「存储到文件」，保存 export.zip（不需要解压）。',
    art: (
      <Phone>
        <div className="mt-auto space-y-1 rounded-t-lg bg-[var(--fill)] p-1.5">
          <div className="rounded bg-[var(--card-strong)] p-1 text-center">export.zip</div>
          <div className="flex items-center gap-1 rounded bg-accent p-1 text-white">
            <span>📁</span>存储到"文件"
          </div>
        </div>
      </Phone>
    ),
  },
  {
    t: '打开 SoundArchive',
    d: '用 Safari 打开 SoundArchive（或从主屏幕启动）。',
    art: (
      <Phone>
        <div className="mt-8 text-center text-[11px] font-bold text-fg">SoundArchive</div>
        <div className="text-center text-[7px] text-fg3">Every hour has a sound.</div>
        <div className="mx-auto mt-3 h-4 w-16 rounded-full bg-accent" />
      </Phone>
    ),
  },
  {
    t: '选择刚刚保存的文件',
    d: '点击「导入健康数据」，在「文件」中找到 export.zip。',
    art: (
      <Phone>
        <b className="text-[10px] text-fg">最近项目</b>
        <div className="flex items-center gap-1 rounded bg-[var(--accent-soft)] p-1">
          <span>🗜️</span>export.zip
        </div>
        <Bar w="70%" />
      </Phone>
    ),
  },
  {
    t: '本地解析，自动生成报告',
    d: '文件在本机流式解析，完成后自动进入你的聆听总览。',
    art: (
      <Phone>
        <b className="text-[10px] text-fg">总览</b>
        <div className="text-[18px] font-bold text-fg">1,284</div>
        <div className="flex h-12 items-end gap-0.5">
          {[30, 50, 40, 70, 60, 85, 65, 90].map((h, i) => (
            <div key={i} className="flex-1 rounded-sm bg-accent" style={{ height: `${h}%`, opacity: 0.5 + i / 16 }} />
          ))}
        </div>
      </Phone>
    ),
  },
];

export function ExportSteps() {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {STEPS.map((s, i) => (
        <Reveal key={s.t} delay={(i % 4) * 0.05}>
          <Card className="h-full p-4 sm:p-5">
            {s.art}
            <div className="mt-4 flex items-center gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-bold text-white">{i + 1}</span>
              <h3 className="text-[15px] font-semibold leading-tight">{s.t}</h3>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-fg2">{s.d}</p>
          </Card>
        </Reveal>
      ))}
    </div>
  );
}

export default function Guide() {
  return (
    <div className="space-y-10">
      <section>
        <SectionTitle title="导出 Apple 健康数据" subtitle="只需在 iPhone 上操作一次，无需解压。" />
        <ExportSteps />
        <Note className="mt-4">
          提示：多年数据的 export.zip 可能有数百 MB。iPhone 上请确保文件已保存在「文件」App 的「我的 iPhone」中（而非尚未下载的 iCloud 占位文件），否则读取可能失败。
        </Note>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card className="p-6">
          <h3 className="flex items-center gap-2 text-[17px] font-semibold">
            <Icon name="file" size={18} /> 支持的文件
          </h3>
          <ul className="mt-3 space-y-2 text-[14px] text-fg2">
            <li>
              <b className="text-fg">export.zip</b>：健康 App 原始导出，自动在压缩包中定位主健康数据 XML（忽略 export_cda.xml、运动路线等），只流式解压这一个文件。
            </li>
            <li>
              <b className="text-fg">export.xml</b>：已解压的主健康数据文件。
            </li>
            <li>
              <b className="text-fg">.soundarchive</b>：SoundArchive 备份（可加密），包含耳机记录与你的设备档案。
            </li>
            <li>
              <b className="text-fg">JSON 备份</b>：SoundArchive 导出的 JSON 备份。
            </li>
            <li>
              <b className="text-fg">CSV</b>：可选的耳机记录表格，格式见右侧。
            </li>
          </ul>
        </Card>
        <Card className="p-6">
          <h3 className="flex items-center gap-2 text-[17px] font-semibold">
            <Icon name="grid" size={18} /> 耳机记录 CSV 格式
          </h3>
          <p className="mt-3 text-[14px] text-fg2">第一行为表头（不区分大小写），至少需要开始时间，以及结束时间或时长：</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-[var(--fill)] p-3 font-mono text-[12px] leading-relaxed">{`startDate,endDate,value,device
2024-05-01 08:00:00 +0800,2024-05-01 08:25:00 +0800,68.5,AirPods Pro
2024-05-01 21:10:00 +0800,2024-05-01 22:02:00 +0800,71.2,AirPods Max`}</pre>
          <ul className="mt-3 space-y-1 text-[13px] text-fg2">
            <li>开始：startDate / start / 开始时间</li>
            <li>结束：endDate / end / 结束时间，或 duration_s / duration_min / 时长(秒) / 时长(分钟)</li>
            <li>分贝：value / dB / dBASPL / 分贝（可选）</li>
            <li>设备：device / 设备 / 耳机（可选）</li>
            <li>没有 UTC 偏移的时间按浏览器当前时区解释，并在数据中心中提示。</li>
          </ul>
        </Card>
      </section>

      <section>
        <SectionTitle title="使用说明" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            ['时间范围', '页面顶部可切换全部时间、最近一年 / 180 / 90 / 30 / 7 天、自然年、指定月份或自定义区间，所有数字、图表与排行同步刷新。「最近 N 天」以数据中最后一天为终点。'],
            ['耳机档案', '每副耳机都有独立档案。可以重命名、设置颜色、选择 AirPods Max 机身配色、导入自己拍摄的照片、填写购买信息，或手动修改型号。'],
            ['合并与拆分', '同一副耳机若因改名等原因被识别成多个设备，可在档案页合并；合并后仍可拆分回原始设备。若导出数据本身无法区分两副同型号耳机，则无法拆分。'],
            ['从统计中排除', '可以把某个设备（例如「未知设备」）排除在总计之外，排除后不计入全部耳机的累计时长。'],
            ['存储模式', '默认临时模式，页面关闭后不保留任何数据。在设置中开启「本地档案」后，耳机分析结果保存在本机浏览器 IndexedDB 中，下次打开直接查看。'],
            ['备份', '浏览器存储可能被系统清理（如 Safari 长期未访问网站）。请定期在「分享与导出」中导出 .soundarchive 备份，可设置密码加密。'],
            ['再次导入', '导入新的健康数据时可选择「合并并去重」——完全相同的记录只保留一条，重复导入不会让时长翻倍。'],
            ['分享卡片', '在「分享与导出」中生成 9:16 / 3:4 / 1:1 / 16:9 图片，可逐项隐藏不想公开的信息。默认隐藏每日具体时间与设备标识。'],
            ['离线使用', 'HTTPS 或 localhost 访问一次后即可离线使用；iPhone 上可「添加到主屏幕」。'],
          ].map(([t, d]) => (
            <Card key={t} className="p-5">
              <h3 className="text-[15px] font-semibold">{t}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-fg2">{d}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
