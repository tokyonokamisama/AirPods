/**
 * Tree-shaken ECharts wrapper. Canvas renderer, local only. Re-renders on theme change,
 * resizes with its container, disposes on unmount.
 */
import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, PolarComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { useApp } from '../store/app';

echarts.use([BarChart, LineChart, PieChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, PolarComponent, VisualMapComponent, MarkLineComponent, CanvasRenderer]);

export interface ChartTheme {
  dark: boolean;
  text1: string;
  text2: string;
  text3: string;
  line: string;
  accent: string;
  surface: string;
  tooltip: Record<string, unknown>;
}

function css(v: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
}

export function readChartTheme(): ChartTheme {
  const dark = document.documentElement.dataset.scheme !== 'light';
  return {
    dark,
    text1: css('--text-1') || (dark ? '#f5f5f7' : '#1d1d1f'),
    text2: css('--text-2'),
    text3: css('--text-3'),
    line: css('--hairline'),
    accent: css('--accent') || '#4c8dff',
    surface: css('--surface') || (dark ? '#121216' : '#f5f5f7'),
    tooltip: {
      backgroundColor: dark ? 'rgba(30,30,34,0.94)' : 'rgba(255,255,255,0.96)',
      borderColor: dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
      borderWidth: 1,
      padding: [8, 12],
      extraCssText: 'border-radius:14px;box-shadow:0 10px 30px -10px rgba(0,0,0,0.35);backdrop-filter:blur(20px);',
      textStyle: { color: dark ? '#f5f5f7' : '#1d1d1f', fontSize: 12 },
      confine: true,
    },
  };
}

/** Re-reads theme whenever prefs change (theme / appearance / accent). */
export function useChartTheme(): ChartTheme {
  const prefs = useApp((s) => s.prefs);
  const [t, setT] = useState<ChartTheme>(() => readChartTheme());
  useEffect(() => {
    const id = requestAnimationFrame(() => setT(readChartTheme()));
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => requestAnimationFrame(() => setT(readChartTheme()));
    mq.addEventListener?.('change', on);
    return () => {
      cancelAnimationFrame(id);
      mq.removeEventListener?.('change', on);
    };
  }, [prefs]);
  return t;
}

export function baseAxis(t: ChartTheme) {
  return {
    axisLine: { lineStyle: { color: t.line } },
    axisTick: { show: false },
    axisLabel: { color: t.text3, fontSize: 11 },
    splitLine: { lineStyle: { color: t.line, type: 'solid' as const } },
  };
}

export function EChart({ option, height = 280, className, ariaLabel, onClick }: { option: EChartsCoreOption; height?: number | string; className?: string; ariaLabel: string; onClick?: (p: { dataIndex: number; seriesIndex: number; data: unknown }) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const motion = useApp((s) => s.prefs.motion);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    inst.current = c;
    c.on('click', (p) => clickRef.current?.(p as never));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      inst.current = null;
    };
  }, []);

  useEffect(() => {
    const reduce = motion !== 'full' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    inst.current?.setOption({ animation: !reduce, animationDuration: 700, animationEasing: 'cubicOut', textStyle: { fontFamily: 'inherit' }, ...option }, { notMerge: true });
  }, [option, motion]);

  return <div ref={ref} className={className} style={{ height, width: '100%' }} role="img" aria-label={ariaLabel} />;
}
