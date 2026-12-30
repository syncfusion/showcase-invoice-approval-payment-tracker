import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compactMoney, moneyCents } from '../src/domain/format.ts';
import { discountCents, discountDate, dueDate, matchInvoice, normalNumber, varianceLabel } from '../src/domain/matching.ts';
import { monthlyVolume } from '../src/domain/metrics.ts';
import type { Invoice, PayablesData } from '../src/domain/types.ts';
import { validateData } from '../src/domain/validate.ts';
import { exceptionCounts, filterInvoices, invoiceViews, NO_FILTERS, openPayablesCents } from '../src/domain/view.ts';

const file = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url));
const data = JSON.parse(file('data/payables.json').toString()) as PayablesData;
const invoice = (id: string) => data.invoices.find(i => i.id === id)!;
const vendorOf = (i: Invoice) => data.vendors.find(v => v.id === i.vendorId)!;

/** One order line and one invoice line, with the rest of the fixture's shape. */
function small(ordered: [number, number], receipts: number[], billed: [number, number]): [PayablesData, Invoice] {
  const base = invoice('INV-1287'), one: Invoice = { ...base, purchaseOrderId: 'PO-1', lines: [{ id: 'L1', purchaseOrderLineId: 'P1', description: 'Item', quantity: billed[0], unitPriceCents: billed[1] }] };
  return [{ ...data, invoices: [one], purchaseOrders: [{ id: 'PO-1', vendorId: base.vendorId, orderDate: '2026-11-01', buyerId: 'PER-01', lines: [{ id: 'P1', description: 'Item', quantity: ordered[0], unitPriceCents: ordered[1] }] }],
    receipts: receipts.map((n, i) => ({ id: `R${i}`, purchaseOrderId: 'PO-1', date: '2026-12-01', lines: [{ purchaseOrderLineId: 'P1', quantityReceived: n }] })) }, one];
}
const types = (value: [PayablesData, Invoice]) => matchInvoice(...value).open.map(e => e.type);

test('price tolerance: over, at, just over and under', () => {
  assert.deepEqual(types(small([10, 18000], [10], [10, 18900])), ['price']);
  assert.deepEqual(types(small([10, 10000], [10], [10, 10200])), []);
  assert.deepEqual(types(small([10, 10000], [10], [10, 10201])), ['price']);
  assert.deepEqual(types(small([10, 10000], [10], [10, 9500])), []);
  assert.equal(varianceLabel(0.05, 2), '+5.0%'); assert.equal(varianceLabel(0.02, 2), '+2.0%'); assert.equal(varianceLabel(0.0201, 2), 'just over 2%'); assert.equal(varianceLabel(-0.05, 2), '-5.0%');
});
test('quantity: over received, two receipts, nothing received', () => {
  assert.deepEqual(types(small([10, 100], [8], [10, 100])), ['quantity']);
  assert.deepEqual(types(small([10, 100], [5, 5], [10, 100])), []);
  assert.deepEqual(types(small([10, 100], [], [10, 100])), ['not-received']);
});
test('INV-1287 has the expected figures', () => {
  const i = invoice('INV-1287'), m = matchInvoice(data, i);
  assert.equal(i.stage, 'exception'); assert.equal(vendorOf(i).name, 'Harbor Office Supply'); assert.equal(m.order!.id, 'PO-5287');
  assert.equal(moneyCents(m.totalCents), '$11,760.00'); assert.equal(moneyCents(m.matchedCents), '$10,560.00');
  assert.deepEqual(m.open.map(e => e.id), ['price:INV-1287-L1', 'quantity:INV-1287-L2']); assert.equal(m.lines[0].variance, 0.05); assert.equal(m.lines[1].received, 8);
  assert.equal(dueDate(i, vendorOf(i)), '2027-01-07'); assert.equal(discountDate(i, vendorOf(i)), '2026-12-18');
  assert.equal(discountCents(1056000, '2026-12-17', '2026-12-18'), 21120); assert.equal(discountCents(1056000, '2026-12-18', '2026-12-18'), 21120); assert.equal(discountCents(1056000, '2026-12-19', '2026-12-18'), 0);
});
test('a repeated vendor invoice number is a possible duplicate, on the later invoice only', () => {
  assert.equal(normalNumber('HB-1042'), normalNumber('hb 1042'));
  assert.ok(matchInvoice(data, invoice('INV-1293')).open.some(e => e.type === 'duplicate')); assert.deepEqual(matchInvoice(data, invoice('INV-1284')).open, []);
});
test('fixture: counts, dates, ids, scenarios and totals', () => {
  assert.equal(validateData(data), null); assert.equal(data.invoices.length, 300); assert.equal(data.vendors.length, 24); assert.equal(data.people.length, 8); assert.equal(data.letters.length, 4);
  const received = data.invoices.map(i => i.receivedDate).sort(); assert.equal(received[0], '2025-10-01'); assert.equal(received.at(-1), '2026-12-15');
  const stages = Object.groupBy(data.invoices, i => i.stage); assert.deepEqual([stages['to-match']!.length, stages.exception!.length, stages['awaiting-approval']!.length, stages.rejected!.length], [8, 12, 9, 4]);
  assert.deepEqual(new Set(exceptionCounts(data).filter(e => e.count).map(e => e.type)).size, 5);
  assert.ok(invoiceViews(data).some(v => v.status === 'exception' && v.dueState === 'overdue'));
  for (const p of data.payments) { const v = invoiceViews(data).find(x => x.invoice.id === p.invoiceId)!; assert.equal(p.amountCents + p.discountCents, v.match.payableCents, p.id); assert.equal(p.discountCents, discountCents(v.match.payableCents, p.scheduledDate, discountDate(v.invoice, v.vendor)), p.id); }
  assert.equal(monthlyVolume(data, { from: '2025-10-01', to: data.demoToday }).reduce((s, m) => s + m.paidCents, 0), data.payments.filter(p => p.status === 'paid').reduce((s, p) => s + p.amountCents, 0));
  assert.equal(openPayablesCents(data), PINNED_OPEN);
});
const PINNED_OPEN = 51985189;
test('every missing order can be linked: the vendor has one with the same items', () => {
  for (const i of data.invoices.filter(x => !x.purchaseOrderId)) assert.ok(data.purchaseOrders.some(o => o.vendorId === i.vendorId && i.lines.every(l => o.lines.some(x => x.description === l.description))), i.id);
});
test('filters combine with AND, statuses with OR, search ignores case', () => {
  const all = invoiceViews(data), f = (x: object) => filterInvoices(all, { ...NO_FILTERS, ...x }).length;
  assert.equal(f({ statuses: ['exception'] }), 12); assert.equal(f({ statuses: ['exception', 'to-match'] }), 20); assert.equal(f({ search: 'inv-1287' }), 1); assert.equal(f({ search: 'po-5287' }), 1);
  assert.equal(f({ statuses: ['exception'], vendor: 'VEN-01' }), 2); assert.equal(f({ exception: 'duplicate' }), 1); assert.equal(f({ search: 'nothing like this' }), 0);
});
test('validation names the first problem', () => {
  const broken = (change: (d: PayablesData) => void) => { const d = structuredClone(data); change(d); return validateData(d); };
  assert.match(broken(d => { (d as { schemaVersion: number }).schemaVersion = 9; })!, /Schema version 9/); assert.match(broken(d => { d.invoices[1].id = d.invoices[0].id; })!, /appears twice/);
  assert.match(broken(d => { d.invoices[0].lines[0].unitPriceCents = 1.5; })!, /amount/);
  assert.match(broken(d => { d.invoices.find(i => i.id === 'INV-1287')!.stage = 'awaiting-approval'; })!, /stage its match does not allow/); assert.match(broken(d => { d.payments[0].invoiceId = 'INV-1287'; })!, /not approved/);
});
test('format module: full, compact', () => { assert.equal(moneyCents(1176000), '$11,760.00'); assert.equal(compactMoney(1240000), '$1.24M'); });
