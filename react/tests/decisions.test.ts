import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SESSION_KEY, WebStoragePersistence } from '../src/adapters/browserAdapters.ts';
import { PayablesStore } from '../src/application/store.ts';
import type { Result } from '../src/domain/commands.ts';
import { paymentOf } from '../src/domain/decisions.ts';
import { draftLetter } from '../src/domain/letter.ts';
import { matchInvoice } from '../src/domain/matching.ts';
import { agingRows, cashDue, cycleDays, cycleTone, discountCapture, exceptionRate, exceptionRows, exceptionTone, isUnpaidApproved, monthlyVolume, needsAttention, onTimeRate, onTimeTone, paidIn, sumPayable, vendorRows, type Period } from '../src/domain/metrics.ts';
import type { PayablesData, Role } from '../src/domain/types.ts';
import { exceptionCounts, invoiceViews, openPayablesCents } from '../src/domain/view.ts';

const data = JSON.parse(readFileSync(new URL('../public/data/payables.json', import.meta.url), 'utf8')) as PayablesData;
class Memory { map = new Map<string, string>(); getItem = (k: string) => this.map.get(k) ?? null; setItem = (k: string, v: string) => { this.map.set(k, v); }; removeItem = (k: string) => { this.map.delete(k); }; }
async function open(role: Role = 'ap-manager', memory = new Memory()) { const s = new PayablesStore({ load: async () => data }, new WebStoragePersistence(() => memory as unknown as Storage), { date: () => data.demoToday, now: d => `${d}T12:00:00Z` }); await s.load(); if (s.getState().role !== role) s.setRole(role); return s; }
const now = (s: PayablesStore) => s.getState().data!, get = (s: PayablesStore, id: string) => now(s).invoices.find(i => i.id === id)!, audits = (s: PayablesStore) => now(s).auditEntries.length;
/** The command works and writes exactly one audit entry. */
const does = (s: PayablesStore, run: () => Result) => { const before = audits(s), r = run(); assert.ok(r.ok, JSON.stringify(r)); assert.equal(audits(s), before + 1); };
/** The command changes nothing and says why. */
const refuses = (s: PayablesStore, run: () => Result, why: RegExp) => { const before = s.getState().changes, r = run(); assert.equal(r.ok, false); if (!r.ok) assert.match(Object.values(r.errors).join(), why); assert.equal(s.getState().changes, before); };
const ID = 'INV-1287', REASON = 'Two desks are still on back order.', YEAR: Period = { from: '2026-01-01', to: '2026-12-15' };

test('the approval journey, with the expected figures', async () => {
  const s = await open('finance-operations'), before = openPayablesCents(data), stuck = invoiceViews(data).filter(v => v.status === 'exception').length;
  does(s, () => s.payMatchedAmount({ invoiceId: ID, reason: REASON }));
  const draft = draftLetter(now(s), get(s, ID)); for (const text of ['$11,760.00', '$10,560.00', '$1,200.00', 'PO-5287', 'HO-1860', '10 billed, 8 received', '+5.0%']) assert.ok(draft.sfdt.includes(text), text);
  does(s, () => s.saveLetter({ id: null, invoiceId: ID, ...draft })); assert.equal(now(s).letters.at(-1)!.id, 'LTR-05'); assert.equal(now(s).letters.at(-1)!.vendorId, 'VEN-01');
  refuses(s, () => s.approve(ID), /Only the AP Manager/); s.setRole('ap-manager'); does(s, () => s.approve(ID));
  refuses(s, () => s.schedulePayment({ invoiceId: ID, date: '2026-12-14', method: 'ACH' }), /or later/); refuses(s, () => s.schedulePayment({ invoiceId: ID, date: '2026-12-19', method: 'ACH' }), /weekday/); refuses(s, () => s.schedulePayment({ invoiceId: ID, date: null, method: 'ACH' }), /Choose a weekday/);
  does(s, () => s.schedulePayment({ invoiceId: ID, date: '2026-12-17', method: 'ACH' }));
  const p = paymentOf(now(s), ID)!; assert.deepEqual([p.discountCents, p.amountCents, p.status], [21120, 1034880, 'scheduled']); assert.match(p.id, /^PAY-9264$/); assert.ok(!data.payments.some(x => x.id === p.id));
  assert.equal(before - openPayablesCents(now(s)), 120000); assert.equal(invoiceViews(now(s)).filter(v => v.status === 'exception').length, stuck - 1);
  assert.deepEqual(now(s).auditEntries.slice(-4).map(a => a.action), ['matched-amount', 'letter-saved', 'approved', 'payment-scheduled']);
});
test('the discount is taken on its last day and lost the next working day', async () => {
  const s = await open(); s.payMatchedAmount({ invoiceId: ID, reason: REASON }); s.approve(ID); s.schedulePayment({ invoiceId: ID, date: '2026-12-18', method: 'ACH' }); assert.equal(paymentOf(now(s), ID)!.discountCents, 21120);
  does(s, () => s.reschedulePayment({ invoiceId: ID, date: '2026-12-21' })); assert.deepEqual([paymentOf(now(s), ID)!.discountCents, paymentOf(now(s), ID)!.amountCents], [0, 1056000]); refuses(s, () => s.reschedulePayment({ invoiceId: ID, date: '2026-12-21' }), /different date/);
});
test('hold, release, and mark as paid only on the scheduled day', async () => {
  const s = await open(), id = 'INV-1270'; refuses(s, () => s.markPaid(id), /not today/); refuses(s, () => s.holdPayment({ invoiceId: id, reason: 'no' }), /at least 10/); refuses(s, () => s.releasePayment({ invoiceId: id, date: '2026-12-16' }), /not on hold/);
  does(s, () => s.holdPayment({ invoiceId: id, reason: REASON })); refuses(s, () => s.reschedulePayment({ invoiceId: id, date: '2026-12-16' }), /Only a scheduled/); refuses(s, () => s.releasePayment({ invoiceId: id, date: '2026-12-11' }), /or later/);
  does(s, () => s.releasePayment({ invoiceId: id, date: '2026-12-15' })); does(s, () => s.markPaid(id)); assert.deepEqual([paymentOf(now(s), id)!.status, paymentOf(now(s), id)!.paidDate], ['paid', '2026-12-15']); refuses(s, () => s.markPaid(id), /Only a scheduled/); refuses(s, () => s.undoApproval(id), /already scheduled/);
});
test('send back clears settlements and the match runs again', async () => {
  const s = await open(); s.payMatchedAmount({ invoiceId: ID, reason: REASON }); refuses(s, () => s.sendBack({ invoiceId: ID, reason: '' }), /at least 10/); does(s, () => s.sendBack({ invoiceId: ID, reason: REASON }));
  assert.equal(get(s, ID).stage, 'exception'); assert.equal(matchInvoice(now(s), get(s, ID)).open.length, 2); assert.equal(get(s, ID).settlement, null); assert.equal(get(s, ID).returned, null);
});
test('a clean invoice sent back waits as returned until the match is confirmed', async () => {
  const s = await open(), id = 'INV-1288'; does(s, () => s.sendBack({ invoiceId: id, reason: 'Check the delivery address first.' }));
  assert.deepEqual(matchInvoice(now(s), get(s, id)).open.map(e => e.type), ['returned']); assert.equal(exceptionCounts(now(s)).find(e => e.type === 'returned')!.count, 1); does(s, () => s.confirmMatch(id)); assert.equal(get(s, id).stage, 'awaiting-approval'); assert.equal(matchInvoice(now(s), get(s, id)).open.length, 0);
});
test('reject is final; undo works only before a payment', async () => {
  const s = await open(); refuses(s, () => s.approve(ID), /awaiting approval/); does(s, () => s.reject({ invoiceId: ID, reason: 'Billed to the wrong company.' })); assert.equal(get(s, ID).stage, 'rejected');
  for (const run of [() => s.approve(ID), () => s.sendBack({ invoiceId: ID, reason: REASON }), () => s.reject({ invoiceId: ID, reason: REASON }), () => s.confirmMatch(ID), () => s.undoApproval(ID)]) refuses(s, run, /./);
  does(s, () => s.approve('INV-1288')); does(s, () => s.undoApproval('INV-1288')); assert.equal(get(s, 'INV-1288').stage, 'awaiting-approval');
});
test('Finance Operations cannot decide or pay', async () => {
  const s = await open('finance-operations'); for (const run of [() => s.approve('INV-1288'), () => s.reject({ invoiceId: ID, reason: REASON }), () => s.sendBack({ invoiceId: 'INV-1288', reason: REASON }), () => s.undoApproval('INV-1271'), () => s.schedulePayment({ invoiceId: 'INV-1271', date: '2026-12-17', method: 'ACH' }), () => s.reschedulePayment({ invoiceId: 'INV-1270', date: '2026-12-17' }), () => s.holdPayment({ invoiceId: 'INV-1270', reason: REASON }), () => s.releasePayment({ invoiceId: 'INV-1264', date: '2026-12-17' }), () => s.markPaid('INV-1270')]) refuses(s, run, /Only the AP Manager/);
});
test('rejecting the original clears the duplicate, and the session still loads', async () => {
  const memory = new Memory(), s = await open('ap-manager', memory); s.reject({ invoiceId: 'INV-1284', reason: 'Billed to the wrong company.' }); assert.equal(matchInvoice(now(s), get(s, 'INV-1293')).open.length, 0);
  const again = await open('ap-manager', memory); assert.equal(get(again, 'INV-1284').stage, 'rejected'); assert.equal(again.getState().notice, null); does(again, () => again.confirmMatch('INV-1293')); assert.ok(memory.getItem(SESSION_KEY));
});
test('an order another invoice bills cannot be linked', async () => { const s = await open(), i = get(s, 'INV-1289'); refuses(s, () => s.linkPurchaseOrder({ invoiceId: i.id, purchaseOrderId: 'PO-5287' }), /already bills/); });
test('letters: names, size, rename, delete, ids are not reused', async () => {
  const s = await open('finance-operations'), letter = data.letters[0], base = { id: null, invoiceId: letter.invoiceId, sfdt: '{}' };
  refuses(s, () => s.saveLetter({ ...base, name: 'ab' }), /3 to 80/); refuses(s, () => s.saveLetter({ ...base, name: 'a/b/c' }), /cannot contain/); refuses(s, () => s.saveLetter({ ...base, name: letter.name.toUpperCase() }), /already has/); refuses(s, () => s.saveLetter({ ...base, name: 'Large letter', sfdt: 'x'.repeat(500 * 1024 + 1) }), /500 KB/);
  does(s, () => s.saveLetter({ ...base, name: 'Follow-up' })); does(s, () => s.saveLetter({ ...base, id: 'LTR-05', name: 'Follow-up', sfdt: '{"a":1}' })); assert.equal(now(s).letters.length, 5); does(s, () => s.renameLetter({ id: 'LTR-05', name: 'Second notice' })); refuses(s, () => s.renameLetter({ id: 'LTR-05', name: letter.name }), /already has/);
  does(s, () => s.deleteLetter('LTR-05')); does(s, () => s.deleteLetter('LTR-01')); assert.equal(now(s).letters.length, 3); refuses(s, () => s.deleteLetter('LTR-01'), /no longer exists/); s.saveLetter({ ...base, name: 'Third notice' }); assert.equal(now(s).letters.at(-1)!.id, 'LTR-06');
});
test('metrics agree with the lists they summarise, before and after edits', async () => {
  const s = await open(), check = (d: PayablesData) => {
    const views = invoiceViews(d), unpaid = views.filter(isUnpaidApproved), pending = views.filter(v => ['to-match', 'exception', 'awaiting-approval'].includes(v.status));
    assert.equal(sumPayable(unpaid) + sumPayable(pending), openPayablesCents(d)); assert.equal(cashDue(d, unpaid).reduce((t, b) => t + b.cents, 0), sumPayable(unpaid)); assert.equal(cashDue(d, unpaid).reduce((t, b) => t + b.count, 0), unpaid.length); assert.equal(agingRows(d).reduce((t, r) => t + r.amount, 0), openPayablesCents(d));
    assert.equal(monthlyVolume(d, YEAR).reduce((t, m) => t + m.paidCents, 0), paidIn(d, YEAR).reduce((t, v) => t + v.payment!.amountCents, 0)); assert.equal(vendorRows(d, YEAR).reduce((t, r) => t + r.invoices, 0), exceptionRate(d, YEAR).received); assert.equal(vendorRows(d, YEAR).reduce((t, r) => t + r.discountCents, 0), discountCapture(paidIn(d, YEAR)).takenCents);
    assert.equal(exceptionRows(d, { from: '2025-10-01', to: '2026-12-15' }).filter(r => r.state === 'Open').length, exceptionCounts(d).reduce((t, e) => t + e.count, 0));
    for (const v of needsAttention(d)) assert.ok(v.why && v.status !== 'paid');
  };
  check(data); s.payMatchedAmount({ invoiceId: ID, reason: REASON }); s.approve(ID); s.schedulePayment({ invoiceId: ID, date: '2026-12-15', method: 'ACH' }); check(now(s)); s.markPaid(ID); check(now(s));
  assert.equal(monthlyVolume(data, YEAR).length, 12); const none: Period = { from: '2024-01-01', to: '2024-01-31' }; assert.equal(cycleDays(paidIn(data, none)), null); assert.equal(onTimeRate(paidIn(data, none)), null); assert.equal(exceptionRate(data, none).rate, null);
});
test('pinned headline figures', () => { const paid = paidIn(data, YEAR); assert.equal(paid.length, 210); assert.equal((onTimeRate(paid)! * 100).toFixed(1), '92.4'); assert.equal(cycleDays(paid)!.toFixed(1), '24.1'); assert.equal((exceptionRate(data, YEAR).rate! * 100).toFixed(1), '13.3'); });
test('colour bands at their edges', () => { assert.deepEqual([0.95, 0.949, 0.9, 0.899].map(onTimeTone), ['success', 'warning', 'warning', 'danger']); assert.deepEqual([10, 10.1, 15, 15.1].map(cycleTone), ['success', 'warning', 'warning', 'danger']); assert.deepEqual([0.1, 0.101, 0.2, 0.201].map(exceptionTone), ['success', 'warning', 'warning', 'danger']); });
test('an older saved session is discarded with a notice', async () => { const memory = new Memory(); memory.setItem(SESSION_KEY, JSON.stringify({ overlayVersion: 1, datasetVersion: data.datasetVersion, actingRole: 'ap-manager', changes: { invoices: [], auditEntries: [] } })); const s = await open('finance-operations', memory); assert.match(s.getState().notice!, /cleared/); });
