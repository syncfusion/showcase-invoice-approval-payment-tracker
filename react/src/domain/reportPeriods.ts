// The period choices for Overview and Reports. They hold for any demo date, including the first days of a year.
import { addDays } from './dates.ts';
import type { Period } from './metrics.ts';
import { reportingPresets } from './periods.ts';

export type PeriodChoice = Period & { label: string };
/** The 365 days ending today: full in every week of the year, unlike the year to date. */
export const lastYear = (today: string): Period => ({ from: addDays(today, -364), to: today });

const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Last 12 months, the latest complete quarters, the year to date, the latest complete year, then everything. */
export function periodChoices(received: string[], today: string): { first: string; choices: PeriodChoice[] } {
  const first = [...received].sort()[0], choices: PeriodChoice[] = [{ label: 'Last 12 months', ...lastYear(today) }];
  let quarters = 0;
  for (const p of reportingPresets(received.map(d => d.slice(0, 7)), { quarters: 4, yearToDateLabel: year => `${year} to date` })) {
    const from = iso(p.start), to = iso(p.end), unfinished = to > today;
    if (p.group === 'Range') { choices.push({ label: p.label, from: first, to: today }); continue; }
    if (from < first || (p.group === 'Quarters' && (unfinished || ++quarters > 3))) continue;
    // In December the year in progress looks complete by its months.
    choices.push({ label: unfinished ? `${from.slice(0, 4)} to date` : p.label, from, to: unfinished ? today : to });
  }
  return { first, choices };
}
