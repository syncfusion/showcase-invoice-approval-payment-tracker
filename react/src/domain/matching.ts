// Three-way match: the invoice against its purchase order (price) and its receipts (quantity).
import { addDays } from './dates.ts';
import type { ExceptionType, Invoice, InvoiceLine, OrderLine, PayablesData, PurchaseOrder, Terms, Vendor } from './types.ts';

export interface MatchException { id: string; type: ExceptionType; lineId: string | null; title: string; detail: string }
export interface LineMatch { line: InvoiceLine; order: OrderLine | null; received: number; available: number; variance: number | null; overPrice: boolean; overQuantity: boolean; notReceived: boolean; amountCents: number; matchedCents: number }
export interface MatchResult { order: PurchaseOrder | null; lines: LineMatch[]; exceptions: MatchException[]; open: MatchException[]; totalCents: number; matchedCents: number; payableCents: number }

export const EXCEPTION_NAMES: Record<ExceptionType, string> = { 'missing-po': 'Missing purchase order', 'not-received': 'Not received', quantity: 'Quantity over received', price: 'Price over tolerance', duplicate: 'Possible duplicate', returned: 'Returned by AP Manager' };
export const TERMS_NAMES: Record<Terms, string> = { NET30: 'Net 30', NET45: 'Net 45', '2/10NET30': '2/10 net 30' };

export const invoiceTotal = (invoice: Invoice): number => invoice.lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
export const normalNumber = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');
export const dueDate = (invoice: Invoice, vendor: Vendor): string => addDays(invoice.invoiceDate, vendor.terms === 'NET45' ? 45 : 30);
export const discountDate = (invoice: Invoice, vendor: Vendor): string | null => (vendor.terms === '2/10NET30' ? addDays(invoice.invoiceDate, 10) : null);
/** 2% of the payable amount, half up to a cent, when paid by the discount date. */
export const discountCents = (payableCents: number, payOn: string, lastDay: string | null): number => (lastDay && payOn <= lastDay ? Math.round(payableCents * 2 / 100) : 0);

/** 5.0%; a variance that rounds down to the tolerance but is over it says so. */
export function varianceLabel(variance: number, tolerancePct: number): string {
  const text = `${variance > 0 ? '+' : ''}${(variance * 100).toFixed(1)}%`;
  return variance * 100 > tolerancePct && Number((variance * 100).toFixed(1)) <= tolerancePct ? `just over ${tolerancePct}%` : text;
}

interface Index { orders: Map<string, PurchaseOrder>; received: Map<string, number>; byOrder: Map<string, Invoice[]>; byVendor: Map<string, Invoice[]> }
const indexes = new WeakMap<PayablesData, Index>();
const push = (map: Map<string, Invoice[]>, key: string, invoice: Invoice) => { const list = map.get(key); if (list) list.push(invoice); else map.set(key, [invoice]); };
function indexOf(data: PayablesData): Index {
  let index = indexes.get(data);
  if (!index) {
    index = { orders: new Map(data.purchaseOrders.map(o => [o.id, o])), received: new Map(), byOrder: new Map(), byVendor: new Map() };
    for (const receipt of data.receipts) for (const l of receipt.lines) index.received.set(l.purchaseOrderLineId, (index.received.get(l.purchaseOrderLineId) ?? 0) + l.quantityReceived);
    for (const invoice of data.invoices) { push(index.byVendor, invoice.vendorId, invoice); if (invoice.purchaseOrderId) push(index.byOrder, invoice.purchaseOrderId, invoice); }
    indexes.set(data, index);
  }
  return index;
}
const isEarlier = (a: Invoice, b: Invoice): boolean => a.id !== b.id && a.stage !== 'rejected' && (a.receivedDate < b.receivedDate || (a.receivedDate === b.receivedDate && a.id < b.id));

/** The earlier invoice this one seems to repeat. */
export const duplicateOf = (data: PayablesData, invoice: Invoice): Invoice | null =>
  indexOf(data).byVendor.get(invoice.vendorId)?.find(other => isEarlier(other, invoice) && normalNumber(other.vendorInvoiceNumber) === normalNumber(invoice.vendorInvoiceNumber)) ?? null;

export function matchInvoice(data: PayablesData, invoice: Invoice): MatchResult {
  const index = indexOf(data), order = invoice.purchaseOrderId ? index.orders.get(invoice.purchaseOrderId) ?? null : null, exceptions: MatchException[] = [];
  const add = (type: ExceptionType, lineId: string | null, detail: string) => exceptions.push({ id: `${type}:${lineId ?? 'invoice'}`, type, lineId, title: EXCEPTION_NAMES[type], detail });
  const twin = duplicateOf(data, invoice);
  if (!order) add('missing-po', null, 'No purchase order is linked, so prices and quantities cannot be checked.');
  if (twin) add('duplicate', null, `${twin.id} has the same vendor invoice number, ${twin.vendorInvoiceNumber}.`);
  if (invoice.returned) add('returned', null, `“${invoice.returned.reason}” Confirm the match to send it for approval again.`);
  const earlier = order ? (index.byOrder.get(order.id) ?? []).filter(other => isEarlier(other, invoice)) : [];
  const lines = invoice.lines.map((line): LineMatch => {
    const ordered = order?.lines.find(l => l.id === line.purchaseOrderLineId) ?? null, amountCents = line.quantity * line.unitPriceCents;
    if (!ordered) return { line, order: null, received: 0, available: 0, variance: null, overPrice: false, overQuantity: false, notReceived: false, amountCents, matchedCents: amountCents };
    const received = index.received.get(ordered.id) ?? 0;
    const billedBefore = earlier.reduce((sum, other) => sum + other.lines.filter(l => l.purchaseOrderLineId === ordered.id).reduce((s, l) => s + l.quantity, 0), 0);
    const available = Math.max(0, received - billedBefore), over = line.unitPriceCents - ordered.unitPriceCents;
    // Compared in whole cents, so a variance of exactly the tolerance never fails on rounding.
    const overPrice = over * 100 > data.settings.priceTolerancePct * ordered.unitPriceCents, notReceived = received === 0, overQuantity = !notReceived && line.quantity > available;
    if (overPrice) add('price', line.id, `${line.description}: ${varianceLabel(over / ordered.unitPriceCents, data.settings.priceTolerancePct)} against the ordered price. The limit is ${data.settings.priceTolerancePct}%.`);
    if (notReceived) add('not-received', line.id, `${line.description}: ${line.quantity} billed, none received.`);
    if (overQuantity) add('quantity', line.id, `${line.description}: ${line.quantity} billed, ${available} ${billedBefore ? 'received and not yet billed' : 'received'}.`);
    // An unreceived line is its own exception, so it keeps its billed amount here.
    const matchedCents = (notReceived ? line.quantity : Math.min(line.quantity, available)) * (overPrice ? ordered.unitPriceCents : line.unitPriceCents);
    return { line, order: ordered, received, available, variance: over / ordered.unitPriceCents, overPrice, overQuantity, notReceived, amountCents, matchedCents };
  });
  const settled = new Set(invoice.resolutions.map(r => r.exceptionId)), totalCents = invoiceTotal(invoice);
  return { order, lines, exceptions, open: exceptions.filter(e => !settled.has(e.id)), totalCents, matchedCents: lines.reduce((s, l) => s + l.matchedCents, 0), payableCents: invoice.settlement?.amountCents ?? totalCents };
}
