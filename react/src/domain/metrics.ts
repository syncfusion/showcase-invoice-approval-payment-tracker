// Every figure on the Overview, Payments and Reports pages. Each is computed here once, from the same rows its list shows.
import { addDays, daysBetween, weekday } from './dates.ts';
import { shortDay } from './format.ts';
import { EXCEPTION_NAMES, discountDate, invoiceTotal } from './matching.ts';
import type { ExceptionType, PayablesData, Vendor } from './types.ts';
import { invoiceViews, type InvoiceView, type Tone } from './view.ts';

/** Inclusive calendar dates. */
export interface Period { from: string; to: string }
const within = (iso: string | null | undefined, p: Period): boolean => !!iso && iso >= p.from && iso <= p.to;

export const isOpen = (v: InvoiceView): boolean => v.status !== 'paid' && v.status !== 'rejected';
/** Approved work that still has to be paid, held payments included. */
export const isUnpaidApproved = (v: InvoiceView): boolean => v.status === 'approved' || v.status === 'scheduled' || v.status === 'on-hold';
export const sumPayable = (list: InvoiceView[]): number => list.reduce((s, v) => s + v.match.payableCents, 0);
export const paidIn = (data: PayablesData, p: Period): InvoiceView[] => invoiceViews(data).filter(v => within(v.payment?.paidDate, p));

/** Null when nothing was paid, so a page can say "No data" and never 0%. */
export const cycleDays = (list: InvoiceView[]): number | null => (list.length ? list.reduce((s, v) => s + daysBetween(v.invoice.receivedDate, v.payment!.paidDate!), 0) / list.length : null);
export const onTimeRate = (list: InvoiceView[]): number | null => (list.length ? list.filter(v => v.payment!.paidDate! <= v.due).length / list.length : null);
export function discountCapture(list: InvoiceView[]): { takenCents: number; offeredCents: number; rate: number | null } {
  const offered = list.filter(v => discountDate(v.invoice, v.vendor)), offeredCents = offered.reduce((s, v) => s + Math.round(v.match.payableCents * 2 / 100), 0), takenCents = offered.reduce((s, v) => s + v.payment!.discountCents, 0);
  return { takenCents, offeredCents, rate: offeredCents ? takenCents / offeredCents : null };
}
const raisedCache = new WeakMap<PayablesData, Set<string>>();
const everRaised = (data: PayablesData): Set<string> => { let set = raisedCache.get(data); if (!set) { set = new Set(data.auditEntries.filter(a => a.action === 'exception-raised' || a.toStage === 'exception').map(a => a.invoiceId)); raisedCache.set(data, set); } return set; };
export function exceptionRate(data: PayablesData, p: Period, only?: (v: InvoiceView) => boolean): { rate: number | null; raised: number; received: number } {
  const list = invoiceViews(data).filter(v => within(v.invoice.receivedDate, p) && (!only || only(v))), raised = list.filter(v => everRaised(data).has(v.invoice.id)).length;
  return { rate: list.length ? raised / list.length : null, raised, received: list.length };
}

// Colour bands.
export const onTimeTone = (rate: number): Tone => (Math.round(rate * 1000) >= 950 ? 'success' : Math.round(rate * 1000) >= 900 ? 'warning' : 'danger');
export const cycleTone = (days: number): Tone => (Math.round(days * 10) <= 100 ? 'success' : Math.round(days * 10) <= 150 ? 'warning' : 'danger');
export const exceptionTone = (rate: number): Tone => (Math.round(rate * 1000) <= 100 ? 'success' : Math.round(rate * 1000) <= 200 ? 'warning' : 'danger');

/** Invoice totals by received month and amounts paid by paid month, inside the period. */
export function monthlyVolume(data: PayablesData, p: Period): { month: string; invoicedCents: number; paidCents: number }[] {
  const months: string[] = [];
  for (let m = p.from.slice(0, 7); m <= p.to.slice(0, 7); m = addDays(`${m}-28`, 7).slice(0, 7)) months.push(m);
  const rows = new Map(months.map(month => [month, { month, invoicedCents: 0, paidCents: 0 }]));
  for (const i of data.invoices) if (within(i.receivedDate, p)) rows.get(i.receivedDate.slice(0, 7))!.invoicedCents += invoiceTotal(i);
  for (const x of data.payments) if (within(x.paidDate, p)) rows.get(x.paidDate!.slice(0, 7))!.paidCents += x.amountCents;
  return [...rows.values()];
}

export interface Bucket { id: string; label: string; cents: number; count: number; tone: Tone }
/** Approved, unpaid amounts by due week: overdue, this week and the next five, then later. */
export function cashDue(data: PayablesData, list: InvoiceView[]): Bucket[] {
  const today = data.demoToday, monday = addDays(today, -((weekday(today) + 6) % 7)), add = (id: string, label: string, tone: Tone, keep: (v: InvoiceView) => boolean): Bucket => { const rows = list.filter(keep); return { id, label, tone, cents: sumPayable(rows), count: rows.length }; };
  const weeks = Array.from({ length: 6 }, (_, i) => ({ from: addDays(monday, i * 7), to: addDays(monday, i * 7 + 6) }));
  return [add('overdue', 'Overdue', 'danger', v => v.due < today), ...weeks.map((w, i) => add(w.from, i ? `Week of ${shortDay(w.from)}` : 'This week', i ? 'neutral' : 'warning', v => v.due >= today && v.due >= w.from && v.due <= w.to)), add('later', 'Later', 'neutral', v => v.due > weeks[5].to)];
}

export interface AgingRow { id: string; vendor: string; amount: number; status: InvoiceView['status']; due: string; daysOverdue: number; bucket: string }
export const AGING: { label: string; max: number; tone: Tone }[] = [{ label: 'Not due', max: 0, tone: 'neutral' }, { label: '1 to 30 days', max: 30, tone: 'danger' }, { label: '31 to 60 days', max: 60, tone: 'danger' }, { label: '61 to 90 days', max: 90, tone: 'danger' }, { label: 'Over 90 days', max: Infinity, tone: 'danger' }];
export function agingRows(data: PayablesData): AgingRow[] {
  return invoiceViews(data).filter(isOpen).map(v => { const late = Math.max(0, daysBetween(v.due, data.demoToday)); return { id: v.invoice.id, vendor: v.vendor.name, amount: v.match.payableCents, status: v.status, due: v.due, daysOverdue: late, bucket: AGING.find(b => late <= b.max)!.label }; }).sort((a, b) => b.daysOverdue - a.daysOverdue || a.due.localeCompare(b.due));
}
export interface ExceptionRow { id: string; invoiceId: string; vendor: string; type: ExceptionType; label: string; state: 'Open' | 'Settled' | 'Rejected'; received: string; amount: number; detail: string }
/** Every exception found on invoices received in the period, open or settled. */
export const exceptionRows = (data: PayablesData, p: Period): ExceptionRow[] => invoiceViews(data).filter(v => within(v.invoice.receivedDate, p) && v.invoice.stage !== 'to-match').flatMap(v => v.match.exceptions.map(e => ({
  id: `${v.invoice.id} ${e.id}`, invoiceId: v.invoice.id, vendor: v.vendor.name, type: e.type, label: EXCEPTION_NAMES[e.type], state: v.status === 'rejected' ? 'Rejected' as const : v.match.open.includes(e) ? 'Open' as const : 'Settled' as const, received: v.invoice.receivedDate, amount: v.match.totalCents, detail: e.detail })));
export interface VendorRow { id: string; vendor: Vendor; invoices: number; billedCents: number; exceptionRate: number | null; paid: number; onTime: number | null; cycle: number | null; discountCents: number }
export function vendorRows(data: PayablesData, p: Period): VendorRow[] {
  const views = invoiceViews(data), paid = paidIn(data, p);
  return data.vendors.map(vendor => { const mine = views.filter(v => v.vendor.id === vendor.id && within(v.invoice.receivedDate, p)), settled = paid.filter(v => v.vendor.id === vendor.id);
    return { id: vendor.id, vendor, invoices: mine.length, billedCents: mine.reduce((s, v) => s + v.match.totalCents, 0), exceptionRate: exceptionRate(data, p, v => v.vendor.id === vendor.id).rate, paid: settled.length, onTime: onTimeRate(settled), cycle: cycleDays(settled), discountCents: settled.reduce((s, v) => s + v.payment!.discountCents, 0) }; })
    .filter(r => r.invoices || r.paid).sort((a, b) => b.billedCents - a.billedCents);
}

/** Work that is late, held, or close to its due date with something still open. */
export function needsAttention(data: PayablesData): (InvoiceView & { why: string })[] {
  return invoiceViews(data).filter(isOpen).map(v => ({ ...v, why: v.dueState === 'overdue' ? `${daysBetween(v.due, data.demoToday)} days overdue` : v.status === 'on-hold' ? 'Payment on hold' : v.dueState === 'soon' && !isUnpaidApproved(v) ? 'Due within 7 days, not approved' : '' })).filter(v => v.why).sort((a, b) => a.due.localeCompare(b.due));
}
