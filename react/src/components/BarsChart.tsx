// The app's one chart form: columns or bars, with the theme's frame and colours from the palette module.
import { useEffect, useRef, useState } from 'react';
import { BarSeries, Category, ChartComponent, ColumnSeries, DataLabel, Inject, Legend, SeriesCollectionDirective, SeriesDirective, Tooltip, type IPointEventArgs } from '@syncfusion/ej2-react-charts';
import { useTheme } from '../app/theme.tsx';
import { chartTheme, palette, type Palette } from '../styles/palette.ts';
import { useMeasuredWidth } from './ui.tsx';

const SERVICES = [BarSeries, ColumnSeries, Category, Legend, Tooltip, DataLabel], FONT = { size: '12px' }, NONE = { width: 0 };
// A chart measures its labels once. Drawn before the web font arrives, it leaves too little room and clips the long ones, so it waits, three seconds at most.
let fontReady = false;
const font = Promise.race([Promise.all(['400 12px Inter', '600 13px Inter'].map(f => document.fonts.load(f))), new Promise(done => { window.setTimeout(done, 3000); })]).catch(() => undefined).then(() => { fontReady = true; });
export interface BarSeriesSpec { field: string; tip: string; name: string; fill: (colours: Palette) => string }
export interface BarsChartProps { id: string; label: string; rows: object[]; x: string; series: BarSeriesSpec[]; horizontal?: boolean; height?: number; axis?: (value: number) => string; colour?: (colours: Palette) => string[]; onPoint?: (index: number) => void; every?: number }

export function BarsChart({ id, label, rows, x, series, horizontal = false, height = 300, axis, colour, onPoint, every = 1 }: BarsChartProps) {
  const { theme } = useTheme(), colours = palette(theme), [ref, width] = useMeasuredWidth<HTMLDivElement>(), tones = colour?.(colours), type = horizontal ? 'Bar' : 'Column', animation = { enable: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 400 };
  const [ready, setReady] = useState(fontReady);
  useEffect(() => { let live = true; void font.then(() => { if (live) setReady(true); }); return () => { live = false; }; }, []);
  // The chart redraws itself 500 ms after the window changes and now and then keeps an older width. Look once that is over, and redraw it if so.
  const chart = useRef<ChartComponent>(null);
  useEffect(() => { const timer = window.setTimeout(() => { const drawn = chart.current?.element?.querySelector('svg'); if (drawn && Math.abs(drawn.getBoundingClientRect().width - width) > 2) { chart.current!.width = `${width}`; chart.current!.refresh(); } }, 700); return () => window.clearTimeout(timer); }, [width, theme]);
  const data = tones ? rows.map((r, i) => ({ ...r, tone: tones[i] })) : rows;
  return (
    <div ref={ref} style={{ minHeight: height, overflow: 'hidden' }}>{ready && width > 0 && (
      <ChartComponent key={theme} ref={chart} id={id} theme={chartTheme(theme)} background="transparent" width={`${width}`} height={`${height}`} description={label} chartArea={{ border: NONE }} margin={{ left: 4, right: 16, top: 12, bottom: 4 }}
        primaryXAxis={{ valueType: 'Category', majorGridLines: NONE, majorTickLines: NONE, labelStyle: FONT, interval: horizontal ? 1 : width < 520 ? every * 2 : every, labelIntersectAction: horizontal ? 'None' : 'MultipleRows' }} primaryYAxis={{ visible: !!axis, minimum: 0, majorGridLines: axis ? undefined : NONE, labelStyle: FONT, lineStyle: NONE, majorTickLines: NONE, maximumLabels: horizontal ? 1 : 3 }}
        axisLabelRender={e => { if (axis && e.axis.name === 'primaryYAxis') e.text = axis(e.value); }} legendSettings={{ visible: series.length > 1, position: 'Top', alignment: 'Center' }} tooltip={{ enable: true, header: '', format: '${point.tooltip}' }} pointClick={(e: IPointEventArgs) => onPoint?.(e.pointIndex)}>
        <Inject services={SERVICES} />
        <SeriesCollectionDirective>{series.map(s => <SeriesDirective key={s.field} dataSource={data} xName={x} yName={s.field} tooltipMappingName={s.tip} name={s.name} type={type} fill={s.fill(colours)} pointColorMapping={tones ? 'tone' : ''} columnWidth={0.6} columnSpacing={series.length > 1 ? 0.1 : 0} animation={animation}
          cornerRadius={horizontal ? { topRight: 3, bottomRight: 3 } : { topLeft: 3, topRight: 3 }} marker={{ dataLabel: { visible: !axis, position: 'Outer', font: { size: '13px', fontWeight: '600' } } }} />)}</SeriesCollectionDirective>
      </ChartComponent>)}</div>
  );
}
