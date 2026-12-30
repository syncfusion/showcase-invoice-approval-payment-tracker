// Calendar dates as ISO strings, with no time zone.
const DAY = 86_400_000;
const ms = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, days: number): string => new Date(ms(iso) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / DAY);
export const weekday = (iso: string): number => new Date(ms(iso)).getUTCDay();
export const isWeekend = (iso: string): boolean => weekday(iso) % 6 === 0;
export const nextWorkday = (iso: string): string => { let d = iso; while (isWeekend(d)) d = addDays(d, 1); return d; };
export const isCalendarDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(ms(value)) && addDays(value, 0) === value;
