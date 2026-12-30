// The reporting period: presets from the data, any other range on the calendar, kept in the address.
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DateRangePickerComponent, PresetDirective, PresetsDirective, type RangeEventArgs } from '@syncfusion/ej2-react-calendars';
import { isCalendarDate } from '../domain/dates.ts';
import { DATE_FORMAT, isoLabel } from '../domain/format.ts';
import type { Period } from '../domain/metrics.ts';
import { lastYear, periodChoices, type PeriodChoice } from '../domain/reportPeriods.ts';
import type { PayablesData } from '../domain/types.ts';
import { FilterField } from './FilterBar.tsx';
import { isoOf, localDate } from './forms.tsx';

export const periodLabel = (p: Period): string => `${isoLabel(p.from)} to ${isoLabel(p.to)}`;
export interface PeriodState { period: Period; changed: boolean; set: (p: Period | null) => void; first: string; presets: PeriodChoice[] }

/** Defaults to the last 12 months. Nothing ends after the demo's today. */
export function usePeriod(data: PayablesData): PeriodState {
  const [params, setParams] = useSearchParams(), today = data.demoToday;
  const { choices: presets, first } = useMemo(() => periodChoices(data.invoices.map(i => i.receivedDate), today), [data.invoices, today]);
  const from = params.get('from'), to = params.get('to'), usual = useMemo<Period>(() => lastYear(today), [today]);
  const period = useMemo<Period>(() => (isCalendarDate(from) && isCalendarDate(to) && from <= to && from >= first && to <= today ? { from, to } : usual), [from, to, first, today, usual]);
  const set = useCallback((p: Period | null) => setParams(old => { const next = new URLSearchParams(old); if (p && (p.from !== usual.from || p.to !== usual.to)) { next.set('from', p.from); next.set('to', p.to); } else { next.delete('from'); next.delete('to'); } return next; }, { replace: true }), [setParams, usual]);
  return { period, changed: period.from !== usual.from || period.to !== usual.to, set, first, presets };
}

export function PeriodField({ state, today }: { state: PeriodState; today: string }) {
  const change = (e: RangeEventArgs) => { const from = isoOf(e.startDate), to = isoOf(e.endDate); if (e.isInteracted && from && to) state.set({ from, to }); };
  return (
    <FilterField label="Period" size="period" htmlFor="period">
      <DateRangePickerComponent id="period" startDate={localDate(state.period.from)} endDate={localDate(state.period.to)} min={localDate(state.first)} max={localDate(today)} format={DATE_FORMAT} showClearButton={false} htmlAttributes={{ 'aria-label': 'Period' }} change={change}>
        <PresetsDirective>{state.presets.map(p => <PresetDirective key={p.label} label={p.label} start={localDate(p.from)} end={localDate(p.to)} />)}</PresetsDirective>
      </DateRangePickerComponent>
    </FilterField>
  );
}
