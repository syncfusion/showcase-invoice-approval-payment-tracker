import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SESSION_KEY, WebStoragePersistence } from '../src/adapters/browserAdapters.ts';
import { PayablesStore } from '../src/application/store.ts';
import { matchInvoice } from '../src/domain/matching.ts';
import type { PayablesData } from '../src/domain/types.ts';
import { openPayablesCents } from '../src/domain/view.ts';

const data = JSON.parse(readFileSync(new URL('../public/data/payables.json', import.meta.url), 'utf8')) as PayablesData;
class Memory { map = new Map<string, string>(); getItem = (k: string) => this.map.get(k) ?? null; setItem = (k: string, v: string) => { this.map.set(k, v); }; removeItem = (k: string) => { this.map.delete(k); }; }
const clock = { date: () => '2026-12-15', now: (day: string) => `${day}T12:00:00Z` };
async function open(memory = new Memory(), value: unknown = data) { const store = new PayablesStore({ load: async () => value }, new WebStoragePersistence(() => memory as unknown as Storage), clock); await store.load(); return { store, memory }; }
const get = (store: PayablesStore, id: string) => store.getState().data!.invoices.find(i => i.id === id)!;
const audits = (store: PayablesStore) => store.getState().data!.auditEntries.length;
const ID = 'INV-1287', REASON = 'Vendor agreed to bill the rest later.';

test('paying the matched amount settles both exceptions, moves the invoice and writes one audit entry', async () => {
  const { store } = await open(), before = openPayablesCents(data), result = store.payMatchedAmount({ invoiceId: ID, reason: REASON });
  assert.ok(result.ok); const i = get(store, ID), m = matchInvoice(store.getState().data!, i);
  assert.equal(i.stage, 'awaiting-approval'); assert.equal(m.payableCents, 1056000); assert.equal(m.open.length, 0); assert.equal(audits(store), data.auditEntries.length + 1);
  assert.equal(before - openPayablesCents(store.getState().data!), 120000);
  const entry = store.getState().data!.auditEntries.at(-1)!; assert.deepEqual([entry.action, entry.fromStage, entry.toStage, entry.reason, entry.personId, entry.at], ['matched-amount', 'exception', 'awaiting-approval', REASON, 'PER-01', '2026-12-15T12:00:00Z']);
  assert.equal(get(store, ID).settlement!.amountCents, 1056000); assert.equal(data.invoices.find(x => x.id === ID)!.settlement, null);
});
test('refusals change nothing and say why', async () => {
  const { store } = await open(), refuse = (r: { ok: boolean; errors?: Record<string, string> }, pattern: RegExp) => { assert.equal(r.ok, false); assert.match(Object.values(r.errors!).join(), pattern); };
  refuse(store.payMatchedAmount({ invoiceId: ID, reason: '   short    ' }), /at least 10/); refuse(store.payMatchedAmount({ invoiceId: ID, reason: 'x'.repeat(501) }), /500/);
  refuse(store.overrideException({ invoiceId: ID, exceptionId: `price:${ID}-L1`, reason: REASON }), /Only the AP Manager/); refuse(store.payMatchedAmount({ invoiceId: 'INV-1284', reason: REASON }), /already left/);
  refuse(store.payMatchedAmount({ invoiceId: 'INV-1285', reason: REASON }), /no price or quantity/); refuse(store.markNotDuplicate({ invoiceId: ID, exceptionId: `price:${ID}-L1`, reason: REASON }), /another way/);
  refuse(store.confirmMatch(ID), /already left/); refuse(store.linkPurchaseOrder({ invoiceId: 'INV-1289', purchaseOrderId: '' }), /Choose/); refuse(store.linkPurchaseOrder({ invoiceId: 'INV-1289', purchaseOrderId: 'PO-5288' }), /another vendor/);
  refuse(store.linkPurchaseOrder({ invoiceId: ID, purchaseOrderId: 'PO-5287' }), /already linked/);
  assert.equal(audits(store), data.auditEntries.length); assert.equal(store.getState().changes.invoices.length, 0);
});
test('the AP Manager overrides one exception at a time', async () => {
  const { store } = await open(); store.setRole('ap-manager');
  assert.ok(store.overrideException({ invoiceId: ID, exceptionId: `price:${ID}-L1`, reason: REASON }).ok); assert.equal(get(store, ID).stage, 'exception');
  assert.ok(store.overrideException({ invoiceId: ID, exceptionId: `quantity:${ID}-L2`, reason: REASON }).ok); assert.equal(get(store, ID).stage, 'awaiting-approval');
  assert.equal(matchInvoice(store.getState().data!, get(store, ID)).payableCents, 1176000); assert.equal(store.getState().data!.auditEntries.at(-1)!.personId, 'PER-02');
});
test('confirming a match approves clean invoices onward and raises exceptions on the rest', async () => {
  const { store } = await open(); assert.ok(store.confirmMatch('INV-1300').ok); assert.equal(get(store, 'INV-1300').stage, 'awaiting-approval'); assert.ok(store.confirmMatch('INV-1299').ok); assert.equal(get(store, 'INV-1299').stage, 'exception');
});
test('linking the right order runs the match again', async () => {
  const { store } = await open(), i = get(store, 'INV-1289'), order = data.purchaseOrders.find(o => o.id === 'PO-5289')!;
  assert.equal(order.vendorId, i.vendorId); assert.ok(store.linkPurchaseOrder({ invoiceId: i.id, purchaseOrderId: order.id }).ok); assert.equal(get(store, i.id).purchaseOrderId, order.id); assert.equal(get(store, i.id).stage, 'awaiting-approval');
});
test('edits and role survive a reload, stay in their own storage, and reset clears them', async () => {
  const { store, memory } = await open(); store.setRole('ap-manager'); store.payMatchedAmount({ invoiceId: ID, reason: REASON });
  const again = await open(memory); assert.equal(get(again.store, ID).stage, 'awaiting-approval'); assert.equal(again.store.getState().role, 'ap-manager');
  const other = await open(); assert.equal(get(other.store, ID).stage, 'exception');
  again.store.resetDemo(); assert.equal(get(again.store, ID).stage, 'exception'); assert.equal(again.store.getState().role, 'finance-operations'); assert.equal(memory.getItem(SESSION_KEY), null);
});
test('stale, unreadable and contradictory sessions are discarded with a notice', async () => {
  for (const text of ['{oops', JSON.stringify({ overlayVersion: 1, datasetVersion: 'old', changes: { invoices: [], auditEntries: [] }, actingRole: 'ap-manager' }), JSON.stringify({ overlayVersion: 1, datasetVersion: data.datasetVersion, actingRole: 'ap-manager', changes: { invoices: [{ ...data.invoices.find(i => i.id === ID)!, stage: 'approved' }], auditEntries: [] } })]) {
    const memory = new Memory(); memory.setItem(SESSION_KEY, text); const { store } = await open(memory); assert.equal(store.getState().status, 'ready'); assert.ok(store.getState().notice); assert.equal(get(store, ID).stage, 'exception');
  }
});
test('blocked storage keeps working and says so; bad data shows an error', async () => {
  const memory = new Memory(); memory.setItem = () => { throw new Error('full'); }; const { store } = await open(memory); assert.ok(store.payMatchedAmount({ invoiceId: ID, reason: REASON }).ok); assert.match(store.getState().notice!, /not saving/); assert.equal(get(store, ID).stage, 'awaiting-approval');
  const bad = await open(new Memory(), { schemaVersion: 1 }); assert.equal(bad.store.getState().status, 'error');
});
