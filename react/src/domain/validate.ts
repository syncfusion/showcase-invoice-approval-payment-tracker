// Checks a payables file before the app uses it. Returns the first problem in plain words, or null.
import { isCalendarDate } from './dates.ts';
import { matchInvoice } from './matching.ts';
import type { PayablesData } from './types.ts';

const LISTS = ['people', 'vendors', 'purchaseOrders', 'receipts', 'invoices', 'payments', 'auditEntries', 'letters'] as const;
const whole = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;

/** `edited`: a visitor's session, where rejecting one invoice can clear the last exception of another that still waits in Exceptions. */
export function validateData(value: unknown, edited = false): string | null {
  const d = value as PayablesData;
  if (!d || typeof d !== 'object') return 'The file is empty.';
  if (d.schemaVersion !== 2) return `Schema version ${String(d.schemaVersion)} is not supported.`;
  if (typeof d.datasetVersion !== 'string' || !isCalendarDate(d.demoToday) || typeof d.settings?.priceTolerancePct !== 'number') return 'The file settings are incomplete.';
  for (const key of LISTS) {
    if (!Array.isArray(d[key])) return `The list "${key}" is missing.`;
    const seen = new Set<string>();
    for (const item of d[key]) { if (seen.has(item.id)) return `${item.id} appears twice in "${key}".`; seen.add(item.id); }
  }
  const ids = (list: { id: string }[]) => new Set(list.map(x => x.id)), people = ids(d.people), vendors = ids(d.vendors), orders = new Map(d.purchaseOrders.map(o => [o.id, o])), invoices = new Map(d.invoices.map(i => [i.id, i]));
  const orderLines = new Set(d.purchaseOrders.flatMap(o => o.lines.map(l => l.id)));
  for (const o of d.purchaseOrders) if (!vendors.has(o.vendorId) || !people.has(o.buyerId) || !isCalendarDate(o.orderDate) || o.lines.some(l => !whole(l.quantity) || !whole(l.unitPriceCents) || l.unitPriceCents === 0)) return `Purchase order ${o.id} is not valid.`;
  for (const r of d.receipts) if (!orders.has(r.purchaseOrderId) || !isCalendarDate(r.date) || r.lines.some(l => !orderLines.has(l.purchaseOrderLineId) || !whole(l.quantityReceived))) return `Receipt ${r.id} is not valid.`;
  for (const i of d.invoices) {
    if (!vendors.has(i.vendorId)) return `Invoice ${i.id} has an unknown vendor.`;
    if (!isCalendarDate(i.invoiceDate) || !isCalendarDate(i.receivedDate)) return `Invoice ${i.id} has a date that is not valid.`;
    if (!i.lines.length || i.lines.some(l => !whole(l.quantity) || !whole(l.unitPriceCents))) return `Invoice ${i.id} has an amount that is not valid.`;
    const order = i.purchaseOrderId ? orders.get(i.purchaseOrderId) : null;
    if (i.purchaseOrderId && (!order || order.vendorId !== i.vendorId || i.lines.some(l => !order.lines.some(o => o.id === l.purchaseOrderLineId)))) return `Invoice ${i.id} does not fit its purchase order.`;
    const open = matchInvoice(d, i).open.length;
    if ((!edited && i.stage === 'exception' && !open) || ((i.stage === 'awaiting-approval' || i.stage === 'approved') && open)) return `Invoice ${i.id} is in a stage its match does not allow.`;
  }
  const paid = new Set<string>();
  for (const p of d.payments) {
    if (invoices.get(p.invoiceId)?.stage !== 'approved') return `Payment ${p.id} is for an invoice that is not approved.`;
    if (paid.has(p.invoiceId)) return `Invoice ${p.invoiceId} has two payments.`;
    paid.add(p.invoiceId);
    if (!whole(p.amountCents) || !whole(p.discountCents) || !isCalendarDate(p.scheduledDate) || (p.status === 'paid') !== isCalendarDate(p.paidDate)) return `Payment ${p.id} is not valid.`;
  }
  for (const a of d.auditEntries) if (!invoices.has(a.invoiceId) || !people.has(a.personId) || Number.isNaN(Date.parse(a.at))) return `Audit entry ${a.id} is not valid.`;
  for (const l of d.letters) if (!invoices.has(l.invoiceId) || invoices.get(l.invoiceId)!.vendorId !== l.vendorId || !l.name || typeof l.sfdt !== 'string') return `Letter ${l.id} is not valid.`;
  return null;
}
