// What pages read: the baseline with a visitor's changes, and one row per invoice.
import { daysBetween } from './dates.ts';
import { EXCEPTION_NAMES, dueDate, matchInvoice, type MatchResult } from './matching.ts';
import { NO_CHANGES, type Changes, type ExceptionType, type Invoice, type PayablesData, type Payment, type Vendor } from './types.ts';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type Status = 'to-match' | 'exception' | 'awaiting-approval' | 'approved' | 'scheduled' | 'on-hold' | 'paid' | 'rejected';
/** In the order work needs doing. */
export const STATUSES: { id: Status; label: string; tone: Tone }[] = [
  { id: 'exception', label: 'Exception', tone: 'warning' }, { id: 'to-match', label: 'To match', tone: 'neutral' }, { id: 'awaiting-approval', label: 'Awaiting approval', tone: 'info' }, { id: 'approved', label: 'Approved', tone: 'success' },
  { id: 'on-hold', label: 'On hold', tone: 'warning' }, { id: 'scheduled', label: 'Scheduled', tone: 'info' }, { id: 'paid', label: 'Paid', tone: 'success' }, { id: 'rejected', label: 'Rejected', tone: 'danger' },
];
export const statusInfo = (id: Status) => STATUSES.find(s => s.id === id)!;
export const DUE_SOON_DAYS = 7;

export interface InvoiceView { invoice: Invoice; vendor: Vendor; match: MatchResult; payment: Payment | null; status: Status; due: string; dueState: 'overdue' | 'soon' | 'later' | null }

/** Replaces records by id and appends the new ones. */
function merge<T extends { id: string }>(baseline: T[], changed: T[]): T[] {
  if (!changed.length) return baseline;
  const edits = new Map(changed.map(x => [x.id, x])), known = new Set(baseline.map(x => x.id));
  return [...baseline.map(x => edits.get(x.id) ?? x), ...changed.filter(x => !known.has(x.id))];
}
const applied = new WeakMap<Changes, { baseline: PayablesData; data: PayablesData }>();
export function applyChanges(baseline: PayablesData, changes: Changes): PayablesData {
  const known = applied.get(changes);
  if (known?.baseline === baseline) return known.data;
  const gone = new Set(changes.deletedLetters);
  const data = changes === NO_CHANGES ? baseline : { ...baseline, invoices: merge(baseline.invoices, changes.invoices), payments: merge(baseline.payments, changes.payments), letters: merge(baseline.letters, changes.letters).filter(l => !gone.has(l.id)), auditEntries: [...baseline.auditEntries, ...changes.auditEntries] };
  applied.set(changes, { baseline, data });
  return data;
}

const views = new WeakMap<PayablesData, InvoiceView[]>();
export function invoiceViews(data: PayablesData): InvoiceView[] {
  let list = views.get(data);
  if (!list) {
    const vendors = new Map(data.vendors.map(v => [v.id, v])), payments = new Map(data.payments.map(p => [p.invoiceId, p]));
    list = data.invoices.map((invoice): InvoiceView => {
      const vendor = vendors.get(invoice.vendorId)!, payment = payments.get(invoice.id) ?? null, due = dueDate(invoice, vendor), left = daysBetween(data.demoToday, due), status: Status = payment?.status ?? invoice.stage;
      return { invoice, vendor, payment, due, status, match: matchInvoice(data, invoice), dueState: status === 'paid' || status === 'rejected' ? null : left < 0 ? 'overdue' : left <= DUE_SOON_DAYS ? 'soon' : 'later' };
    }).sort((a, b) => STATUSES.findIndex(s => s.id === a.status) - STATUSES.findIndex(s => s.id === b.status) || (a.status === 'paid' ? b.due.localeCompare(a.due) : a.due.localeCompare(b.due)) || a.invoice.id.localeCompare(b.invoice.id));
    views.set(data, list);
  }
  return list;
}

export interface InvoiceFilters { vendor: string | null; statuses: Status[]; exception: ExceptionType | null; search: string }
export const NO_FILTERS: InvoiceFilters = { vendor: null, statuses: [], exception: null, search: '' };
/** Fields combine with AND; statuses combine with OR. */
export function filterInvoices(list: InvoiceView[], f: InvoiceFilters): InvoiceView[] {
  const q = f.search.trim().toLowerCase();
  return list.filter(v => (!f.vendor || v.vendor.id === f.vendor) && (!f.statuses.length || f.statuses.includes(v.status)) && (!f.exception || v.match.open.some(e => e.type === f.exception))
    && (!q || [v.invoice.id, v.invoice.vendorInvoiceNumber, v.vendor.name, v.invoice.purchaseOrderId ?? ''].some(t => t.toLowerCase().includes(q))));
}

export const openPayablesCents = (data: PayablesData): number => invoiceViews(data).filter(v => v.status !== 'paid' && v.status !== 'rejected').reduce((s, v) => s + v.match.payableCents, 0);
/** Open exceptions by type on invoices in Exceptions; one invoice can have more than one. */
export const exceptionCounts = (data: PayablesData): { type: ExceptionType; label: string; count: number }[] => (Object.keys(EXCEPTION_NAMES) as ExceptionType[])
  .map(type => ({ type, label: EXCEPTION_NAMES[type], count: invoiceViews(data).filter(v => v.status === 'exception').reduce((n, v) => n + v.match.open.filter(e => e.type === type).length, 0) })).sort((a, b) => b.count - a.count);
