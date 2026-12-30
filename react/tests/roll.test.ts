import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SESSION_KEY, WebStoragePersistence, demoClock } from '../src/adapters/browserAdapters.ts';
import { invoicePdf } from '../src/adapters/invoicePdf.ts';
import { PayablesStore } from '../src/application/store.ts';
import { addDays, daysBetween, weekday } from '../src/domain/dates.ts';
import { isoLabel, moneyCents } from '../src/domain/format.ts';
import { dueDate, matchInvoice } from '../src/domain/matching.ts';
import { cashDue, paidIn } from '../src/domain/metrics.ts';
import { lastYear, periodChoices } from '../src/domain/reportPeriods.ts';
import { rollData, weeksSince } from '../src/domain/roll.ts';
import type { PayablesData } from '../src/domain/types.ts';
import { validateData } from '../src/domain/validate.ts';
import { exceptionCounts, invoiceViews, openPayablesCents } from '../src/domain/view.ts';

const data = JSON.parse(readFileSync(new URL('../public/data/payables.json', import.meta.url), 'utf8')) as PayablesData;
const BASE = data.demoToday, WEEKS = Array.from({ length: 105 }, (_, w) => w), ID = 'INV-1287', REASON = 'Checked with the vendor on 2026-12-15.';

test('the demo date is the most recent Tuesday, never before the fixture', () => {
  for (const [date, weeks, today] of [['2026-12-01', 0, '2026-12-15'], ['2026-12-21', 0, '2026-12-15'], ['2026-12-22', 1, '2026-12-22'], ['2026-12-30', 2, '2026-12-29'], ['2027-01-04', 2, '2026-12-29'], ['2027-01-05', 3, '2027-01-05'], ['2027-01-11', 3, '2027-01-05'], ['2028-02-29', 63, '2028-02-29']] as const) {
    assert.equal(weeksSince(BASE, date), weeks, date); assert.equal(rollData(data, weeks).demoToday, today, date); assert.equal(weekday(today), 2);
  }
  for (let d = 0; d < 800; d++) { const date = addDays(BASE, d), age = daysBetween(rollData({ ...data, invoices: [], purchaseOrders: [], receipts: [], payments: [], auditEntries: [], letters: [] }, weeksSince(BASE, date)).demoToday, date); assert.ok(age >= 0 && age <= 6, date); }
});
test('the clock gives the visitor’s own calendar date', () => { const d = new Date(); assert.equal(demoClock.date(), `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); });
test('every week for two years is valid, with the same statuses, amounts and exceptions', () => {
  const facts = (d: PayablesData) => JSON.stringify([invoiceViews(d).map(v => [v.invoice.id, v.status, v.dueState, v.match.payableCents]), exceptionCounts(d), openPayablesCents(d), cashDue(d, invoiceViews(d)).map(({ ...c }) => Object.values(c).filter(x => typeof x === 'number')), paidIn(d, lastYear(d.demoToday)).length]);
  const wanted = facts(data);
  for (const w of WEEKS) { const d = rollData(data, w); assert.equal(validateData(d), null, `week ${w}`); assert.equal(facts(d), wanted, `week ${w}`); }
});
test('only date fields move: numbers, names, reasons and letters stay', () => {
  const blank = (d: PayablesData) => JSON.stringify(d).replace(/"(demoToday|orderDate|date|invoiceDate|receivedDate|scheduledDate|paidDate|createdAt|updatedAt|at)":"\d{4}-\d{2}-\d{2}/g, '"$1":"').replace(/Payment scheduled for \d{4}-\d{2}-\d{2}/g, '');
  const moved = rollData(data, 7); assert.equal(blank(moved), blank(data)); assert.equal(rollData(data, 0), data);
  const days = (d: PayablesData) => (JSON.stringify(d).match(/\b\d{4}-\d{2}-\d{2}/g) ?? []); assert.deepEqual(days(moved), days(data).map(x => addDays(x, 49)));
  assert.doesNotMatch(JSON.stringify(data), /(INV|PO|RCT|PAY)-20\d{2}-\d/);
});
test('each PDF says what its record says, in three weeks', () => {
  for (const w of [0, 3, 63]) {
    const d = rollData(data, w);
    for (const i of d.invoices) {
      const file = Buffer.from(invoicePdf(d, i.id)).toString('latin1'), vendor = d.vendors.find(v => v.id === i.vendorId)!, text = file.match(/\((?:\\.|[^\\)])*\) Tj/g)!.map(t => t.slice(1, -4).replace(/\\(.)/g, '$1'));
      for (const wanted of [vendor.name, i.vendorInvoiceNumber, i.purchaseOrderId ?? 'Not stated', moneyCents(matchInvoice(d, i).totalCents)]) assert.ok(text.includes(wanted), `${i.id}: ${wanted}`);
      assert.equal(text[text.indexOf('Invoice date') + 1], isoLabel(i.invoiceDate), i.id); assert.equal(text[text.indexOf('Due date') + 1], isoLabel(dueDate(i, vendor)), i.id);
      for (const l of i.lines) { const at = text.indexOf(l.description); assert.deepEqual(text.slice(at + 1, at + 4), [l.quantity.toLocaleString('en-US'), moneyCents(l.unitPriceCents), moneyCents(l.quantity * l.unitPriceCents)], i.id); }
      // The index at the end points at each object, or a strict reader refuses the file.
      const at = Number(/startxref\n(\d+)/.exec(file)![1]), offsets = [...file.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].map(m => Number(m[1])); assert.ok(file.startsWith('xref', at)); offsets.forEach((o, n) => assert.ok(file.startsWith(`${n + 1} 0 obj`, o)));
    }
  }
});
test('the default period is full and every choice fits the data, in every week', () => {
  for (const w of WEEKS) {
    const d = rollData(data, w), received = d.invoices.map(i => i.receivedDate), { first, choices } = periodChoices(received, d.demoToday), names = choices.map(c => c.label);
    assert.deepEqual([choices[0].label, daysBetween(choices[0].from, choices[0].to)], ['Last 12 months', 364]); assert.ok(paidIn(d, choices[0]).length > 200);
    for (const c of choices) assert.ok(c.from >= first && c.to <= d.demoToday && c.from <= c.to, `week ${w} ${JSON.stringify(c)}`);
    assert.equal(new Set(names).size, names.length, `week ${w} ${names}`); assert.equal(new Set(choices.map(c => c.from + c.to)).size, choices.length, `week ${w} ${JSON.stringify(choices)}`); assert.equal(names.filter(n => /^Q\d/.test(n)).length, 3, `week ${w} ${names}`);
    assert.ok(names.includes(`${d.demoToday.slice(0, 4)} to date`), `week ${w} ${names}`); assert.equal(names.at(-1), 'Full data');
  }
});

class Memory { map = new Map<string, string>(); getItem = (k: string) => this.map.get(k) ?? null; setItem = (k: string, v: string) => { this.map.set(k, v); }; removeItem = (k: string) => { this.map.delete(k); }; }
async function on(date: string, memory = new Memory()) { const s = new PayablesStore({ load: async () => data }, new WebStoragePersistence(() => memory as unknown as Storage), { date: () => date, now: d => `${d}T12:00:00Z` }); await s.load(); return { s, memory }; }
test('saved edits hold their week with a notice; Reset moves on', async () => {
  const { s, memory } = await on('2026-12-30'); assert.equal(s.getState().data!.demoToday, '2026-12-29'); assert.ok(s.payMatchedAmount({ invoiceId: ID, reason: REASON }).ok); const saved = JSON.stringify(s.getState().data);
  const same = await on('2027-01-04', memory); assert.equal(same.s.getState().notice, null); assert.equal(JSON.stringify(same.s.getState().data), saved);
  const later = await on('2027-01-06', memory); assert.equal(JSON.stringify(later.s.getState().data), saved); assert.match(later.s.getState().notice!, /keep the demo on Dec 29, 2026\. Reset to demo data/);
  later.s.setRole('ap-manager'); assert.ok(later.s.approve(ID).ok); assert.equal(later.s.getState().data!.auditEntries.at(-1)!.at.slice(0, 10), '2026-12-29');
  const again = await on('2027-02-10', memory); assert.equal(again.s.getState().data!.invoices.find(i => i.id === ID)!.stage, 'approved'); assert.equal(again.s.getState().data!.demoToday, '2026-12-29');
  again.s.resetDemo(); const { data: d, notice, baseline } = again.s.getState(); assert.deepEqual([d!.demoToday, baseline!.demoToday, notice, d!.invoices.find(i => i.id === ID)!.stage], ['2027-02-09', '2027-02-09', null, 'exception']); assert.equal(memory.getItem(SESSION_KEY), null);
});
test('with no edits the dates move and the role stays', async () => {
  const { s, memory } = await on('2026-12-30'); s.setRole('ap-manager'); const later = await on('2027-01-06', memory); assert.deepEqual([later.s.getState().data!.demoToday, later.s.getState().role, later.s.getState().notice], ['2027-01-05', 'ap-manager', null]);
});
test('edits saved under the old numbers are cleared once, with a notice', async () => {
  const memory = new Memory(), old = 'invoice-approval-payment-tracker_session_v1'; memory.setItem(old, '{"overlayVersion":2}'); const { s } = await on('2026-12-30', memory); assert.match(s.getState().notice!, /earlier changes were cleared/); assert.equal(memory.getItem(old), null); assert.equal((await on('2026-12-30', memory)).s.getState().notice, null);
});
