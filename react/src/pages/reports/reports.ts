// The four reports as plain rows and columns, so the grid, its totals and every export show the same thing.
import type { ColumnModel } from '@syncfusion/ej2-react-grids';
import { ACTION_NAMES, readable } from '../../domain/audit.ts';
import { ROLE_NAMES } from '../../domain/commands.ts';
import { compactMoney, count, isoLabel, moneyCents, percent, plural, stampLabel } from '../../domain/format.ts';
import { AGING, agingRows, discountCapture, exceptionRate, exceptionRows, onTimeRate, paidIn, vendorRows, type Period } from '../../domain/metrics.ts';
import type { PayablesData } from '../../domain/types.ts';
import { statusInfo } from '../../domain/view.ts';
import type { BarsChartProps } from '../../components/BarsChart.tsx';

export type ReportId = 'aging' | 'exceptions' | 'vendors' | 'audit';
export const REPORTS: { id: ReportId; name: string; about: string }[] = [
  { id: 'aging', name: 'Aging', about: 'What is owed today, by how late it is' }, { id: 'exceptions', name: 'Exceptions', about: 'What did not match on invoices received in the period' },
  { id: 'vendors', name: 'Vendor performance', about: 'Exceptions, payment timing and discounts by vendor' }, { id: 'audit', name: 'Audit trail', about: 'Every step taken in the period, by whom and why' }];
export interface Report { rows: object[]; columns: ColumnModel[]; total: { field: string; format: string } | null; facts: string[]; chart: Omit<BarsChartProps, 'id' | 'height'> & { title: string }; key?: boolean }

const date = (iso: string) => new Date(`${iso}T00:00:00`), from = (px: number) => ({ hideAtMedia: `(min-width: ${px}px)` });
const MONEY = { type: 'number', format: 'C2', textAlign: 'Right', width: 130 } as const, DAY = { type: 'date', format: { type: 'date', format: 'MMM d, yyyy' }, width: 124 } as const, right = (width: number) => ({ type: 'number', textAlign: 'Right', width }) as const;
// Small screens show the main columns; `from` says at which width each other one joins. Exports always have them all.
const INVOICE: ColumnModel = { field: 'invoice', headerText: 'Invoice', width: 134 };

export function buildReport(id: ReportId, data: PayablesData, period: Period): Report {
  if (id === 'aging') {
    const list = agingRows(data), late = list.filter(r => r.daysOverdue > 0), sum = (rows: typeof list) => rows.reduce((s, r) => s + r.amount, 0), bars = AGING.map(b => { const rows = list.filter(r => r.bucket === b.label); return { label: b.label, amount: sum(rows) / 100, tone: b.tone, tip: `${b.label}: ${moneyCents(sum(rows))}, ${plural(rows.length, 'invoice')}` }; });
    return { rows: list.map(r => ({ key: r.id, invoice: r.id, vendor: r.vendor, status: statusInfo(r.status).label, due: date(r.due), late: r.daysOverdue, bucket: r.bucket, amount: r.amount / 100 })), total: { field: 'amount', format: 'C2' }, facts: [`${moneyCents(sum(list))} open`, `${moneyCents(sum(late))} overdue on ${plural(late.length, 'invoice')}`], key: true,
      columns: [INVOICE, { field: 'vendor', headerText: 'Vendor', ...from(640) }, { field: 'status', headerText: 'Status', width: 150, ...from(1280) }, { field: 'due', headerText: 'Due', ...DAY, ...from(640) }, { field: 'late', headerText: 'Days overdue', format: 'N0', ...right(130), ...from(1280) }, { field: 'bucket', headerText: 'Age', width: 124, ...from(768) }, { field: 'amount', headerText: 'Payable', ...MONEY }],
      chart: { title: 'Open payables by age', label: 'Open payables by age', rows: bars, x: 'label', axis: compactMoney, colour: c => bars.map(b => (b.tone === 'danger' ? c.danger : c.neutral)), series: [{ field: 'amount', tip: 'tip', name: 'Open', fill: c => c.neutral }] } };
  }
  if (id === 'exceptions') {
    const list = exceptionRows(data, period), rate = exceptionRate(data, period), tally = new Map<string, number>(); for (const r of list) tally.set(r.label, (tally.get(r.label) ?? 0) + 1);
    const bars = [...tally].sort((a, b) => a[1] - b[1]).map(([label, n]) => ({ label, n, tip: `${label}: ${count(n)} found` }));
    return { rows: list.map(r => ({ key: r.id, invoice: r.invoiceId, vendor: r.vendor, type: r.label, state: r.state, received: date(r.received), detail: r.detail, amount: r.amount / 100 })), total: null, facts: [`${plural(list.length, 'exception')}, ${count(list.filter(r => r.state === 'Open').length)} open`, `Exception rate ${rate.rate === null ? 'No data' : percent(rate.rate)}: ${count(rate.raised)} of ${plural(rate.received, 'invoice')}`],
      columns: [INVOICE, { field: 'vendor', headerText: 'Vendor', width: 180, ...from(1440) }, { field: 'type', headerText: 'Exception', width: 164 }, { field: 'state', headerText: 'State', width: 94, ...from(640) }, { field: 'received', headerText: 'Received', ...DAY, ...from(1280) }, { field: 'detail', headerText: 'Detail', ...from(640) }, { field: 'amount', headerText: 'Billed', ...MONEY, ...from(1024) }],
      chart: { title: 'Exceptions found by type', label: 'Exceptions found by type', rows: bars, x: 'label', horizontal: true, series: [{ field: 'n', tip: 'tip', name: 'Found', fill: c => c.series[0] }] } };
  }
  if (id === 'vendors') {
    const list = vendorRows(data, period), paid = paidIn(data, period), rate = onTimeRate(paid), discount = discountCapture(paid), bars = list.slice(0, 8).reverse().map(r => ({ vendor: r.vendor.name, amount: r.billedCents / 100, tip: `${r.vendor.name}: ${moneyCents(r.billedCents)}, ${plural(r.invoices, 'invoice')}` }));
    return { rows: list.map(r => ({ key: r.id, vendor: r.vendor.name, invoices: r.invoices, billed: r.billedCents / 100, exceptions: r.exceptionRate, paid: r.paid, onTime: r.onTime, cycle: r.cycle, discount: r.discountCents / 100 })), total: { field: 'billed', format: 'C2' }, facts: [`On time ${rate === null ? 'No data' : percent(rate)} of ${plural(paid.length, 'invoice')} paid`, `Discounts ${moneyCents(discount.takenCents)} taken of ${moneyCents(discount.offeredCents)} offered${discount.rate === null ? '' : ` (${percent(discount.rate)})`}`],
      columns: [{ field: 'vendor', headerText: 'Vendor' }, { field: 'invoices', headerText: 'Invoices', format: 'N0', ...right(100), ...from(1280) }, { field: 'billed', headerText: 'Billed', ...MONEY, width: 150 }, { field: 'exceptions', headerText: 'Exception rate', format: 'P1', ...right(132), ...from(768) }, { field: 'paid', headerText: 'Paid', format: 'N0', ...right(80), ...from(1280) }, { field: 'onTime', headerText: 'On time', format: 'P1', ...right(100), ...from(640) }, { field: 'cycle', headerText: 'Days to pay', format: 'N1', ...right(118), ...from(900) }, { field: 'discount', headerText: 'Discounts', ...MONEY, width: 122, ...from(1280) }],
      chart: { title: 'Largest vendors by amount billed', label: 'Largest vendors by amount billed', rows: bars, x: 'vendor', horizontal: true, axis: compactMoney, series: [{ field: 'amount', tip: 'tip', name: 'Billed', fill: c => c.series[0] }] } };
  }
  const people = new Map(data.people.map(p => [p.id, p])), list = data.auditEntries.filter(a => a.at.slice(0, 10) >= period.from && a.at.slice(0, 10) <= period.to).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)), tally = new Map<string, number>(); for (const a of list) tally.set(ACTION_NAMES[a.action], (tally.get(ACTION_NAMES[a.action]) ?? 0) + 1);
  const bars = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 8).reverse().map(([label, n]) => ({ label, n, tip: `${label}: ${plural(n, 'entry', 'entries')}` }));
  return { rows: list.map(a => ({ key: a.id, entry: a.id, at: stampLabel(a.at), invoice: a.invoiceId, action: ACTION_NAMES[a.action], person: people.get(a.personId)!.name, role: ROLE_NAMES[people.get(a.personId)!.role], detail: readable(a.detail), reason: a.reason ?? '' })), total: null, facts: [plural(list.length, 'entry', 'entries'), `${plural(new Set(list.map(a => a.invoiceId)).size, 'invoice')}`],
    columns: [{ field: 'entry', headerText: 'Entry', width: 110, ...from(1440) }, { field: 'at', headerText: 'Time (UTC)', width: 160, allowSorting: false, ...from(640) }, INVOICE, { field: 'action', headerText: 'Action', width: 150 }, { field: 'person', headerText: 'Person', width: 130, ...from(1280) }, { field: 'role', headerText: 'Role', width: 160, ...from(1600) }, { field: 'detail', headerText: 'Detail', ...from(900) }, { field: 'reason', headerText: 'Reason', ...from(1200) }],
    chart: { title: 'Entries by action', label: 'Audit entries by action', rows: bars, x: 'label', horizontal: true, series: [{ field: 'n', tip: 'tip', name: 'Entries', fill: c => c.series[0] }] } };
}
export const reportFile = (id: ReportId, data: PayablesData, period: Period): string => (id === 'aging' ? `aging-${data.demoToday}` : `${id}-${period.from}-to-${period.to}`);
export const reportScope = (id: ReportId, data: PayablesData, label: string): string => (id === 'aging' ? `As of ${isoLabel(data.demoToday)}` : label);
