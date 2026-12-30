// Writes public/data/payables.json for the base week. Fixed seed, so every run gives the same file.
// The app moves every date forward by whole weeks when it opens (src/domain/roll.ts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { addDays, daysBetween, nextWorkday } from '../src/domain/dates.ts';
import { discountCents, discountDate, dueDate, matchInvoice } from '../src/domain/matching.ts';
import { validateData } from '../src/domain/validate.ts';

const TODAY = '2026-12-15', FIRST = '2025-10-01';
let seed = 20261215;
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (min, max) => min + Math.floor(random() * (max - min + 1)), pick = list => list[int(0, list.length - 1)], pad = (n, size = 4) => String(n).padStart(size, '0');

const people = [['Priya Nair', 'finance-operations'], ['Marcus Lindgren', 'ap-manager'], ['Tomas Rivera', 'finance-operations'], ['Hana Kobayashi', 'finance-operations'], ['Grace Okafor', 'finance-operations'], ['Ben Whitlock', 'finance-operations'], ['Leila Haddad', 'ap-manager'], ['Owen Carver', 'finance-operations']]
  .map(([name, role], i) => ({ id: `PER-${pad(i + 1, 2)}`, name, role }));
const FO = people.filter(p => p.role === 'finance-operations'), AM = people[1];

const CATALOG = {
  'Office supplies': [['Ergonomic task chair', 18000], ['Height-adjustable desk', 42000], ['Filing cabinet, 4-drawer', 21500], ['Copy paper, case', 4200], ['Whiteboard, 6 ft', 15800]],
  'Raw materials': [['Cold-rolled steel sheet', 13400], ['Aluminum bar stock', 8800], ['Brass fitting, box', 6400], ['Welding wire, spool', 9600]],
  'IT equipment': [['Laptop, 14-inch', 118000], ['Docking station', 21000], ['27-inch monitor', 32500], ['Network switch, 24-port', 64000]],
  Packaging: [['Corrugated carton, bundle', 3600], ['Pallet wrap, case', 5400], ['Printed labels, roll', 1800], ['Foam insert, box', 4700]],
  'Maintenance and repair': [['Conveyor belt section', 56000], ['Bearing kit', 7400], ['Hydraulic hose assembly', 11900], ['Quarterly equipment service', 185000]],
  'Safety equipment': [['Safety glasses, box', 6800], ['Cut-resistant gloves, case', 9200], ['Hard hat', 2600], ['First aid station', 14500]],
};
const VENDORS = [['Harbor Office Supply', 0], ['Calder Steelworks', 1], ['Brightline Systems', 2], ['Pinecrest Packaging', 3], ['Ironbridge Maintenance', 4], ['Sentinel Safety Co.', 5], ['Marlow Paper & Print', 0], ['Tidewater Alloys', 1], ['Quill Data Hardware', 2], ['Foldwell Cartons', 3], ['Apex Conveyor Service', 4], ['Guardwell Workwear', 5],
  ['Lakeshore Furnishings', 0], ['Redstone Metals', 1], ['Nimbus Networks', 2], ['Copperleaf Labels', 3], ['Northgate Hydraulics', 4], ['Summit Protective', 5], ['Oakline Interiors', 0], ['Vantage Fasteners', 1], ['Corebyte Supply', 2], ['Willow & Crate', 3], ['Steadfast Repair Group', 4], ['Clearview Safety', 5]];
const CONTACTS = ['Dana Ellery', 'Ruth Castellan', 'Imran Sheikh', 'Paula Greaves', 'Victor Amsel', 'Joan Tilley'], CITIES = ['Toledo, OH', 'Erie, PA', 'Fort Wayne, IN', 'Akron, OH', 'Lansing, MI', 'Dayton, OH'];
const TERMS = ['2/10NET30', 'NET30', 'NET45', 'NET30'];
const vendors = VENDORS.map(([name, c], i) => ({ id: `VEN-${pad(i + 1, 2)}`, name, category: Object.keys(CATALOG)[c], terms: TERMS[i % 4], contactName: CONTACTS[i % 6], address: `${120 + i * 37} ${pick(['Dock Street', 'Mill Road', 'Commerce Avenue', 'Canal Street'])}, ${CITIES[i % 6]}` }));

const purchaseOrders = [], receipts = [], invoices = [], payments = [], auditEntries = [], letters = [];
const COUNT = 300, OLD = 60, numberOf = k => (k < OLD ? { year: 2025, n: 241 + k } : { year: 2026, n: 61 + k - OLD });
// Problems planted in otherwise clean invoices: roughly one in eight older ones, and the open work listed here.
const RECENT = { 'INV-2026-0300': 'clean', 'INV-2026-0299': 'price', 'INV-2026-0298': 'clean', 'INV-2026-0297': 'clean', 'INV-2026-0296': 'missing-po', 'INV-2026-0295': 'clean', 'INV-2026-0294': 'price', 'INV-2026-0293': 'duplicate', 'INV-2026-0292': 'clean', 'INV-2026-0291': 'quantity', 'INV-2026-0290': 'tolerance', 'INV-2026-0289': 'missing-po', 'INV-2026-0288': 'clean', 'INV-2026-0287': 'anchor', 'INV-2026-0286': 'clean', 'INV-2026-0285': 'not-received', 'INV-2026-0284': 'clean', 'INV-2026-0283': 'price', 'INV-2026-0282': 'split', 'INV-2026-0281': 'just-over', 'INV-2026-0279': 'missing-po', 'INV-2026-0277': 'quantity', 'INV-2026-0274': 'not-received', 'INV-2026-0239': 'price' };
const STAGE = { 'INV-2026-0300': 'to-match', 'INV-2026-0299': 'to-match', 'INV-2026-0298': 'to-match', 'INV-2026-0297': 'to-match', 'INV-2026-0296': 'to-match', 'INV-2026-0295': 'to-match', 'INV-2026-0292': 'to-match', 'INV-2026-0290': 'to-match',
  'INV-2026-0294': 'exception', 'INV-2026-0293': 'exception', 'INV-2026-0291': 'exception', 'INV-2026-0289': 'exception', 'INV-2026-0287': 'exception', 'INV-2026-0285': 'exception', 'INV-2026-0283': 'exception', 'INV-2026-0281': 'exception', 'INV-2026-0279': 'exception', 'INV-2026-0277': 'exception', 'INV-2026-0274': 'exception', 'INV-2026-0239': 'exception',
  'INV-2026-0288': 'awaiting-approval', 'INV-2026-0286': 'awaiting-approval', 'INV-2026-0284': 'awaiting-approval', 'INV-2026-0282': 'awaiting-approval', 'INV-2026-0280': 'awaiting-approval', 'INV-2026-0278': 'awaiting-approval', 'INV-2026-0276': 'awaiting-approval', 'INV-2026-0275': 'awaiting-approval', 'INV-2026-0273': 'awaiting-approval' };
const LONG_TERMS = new Set(['0261', '0262', '0263', '0264', '0265', '0266', '0267', '0269', '0270', '0271', '0272'].map(n => `INV-2026-${n}`));
const span = daysBetween(FIRST, TODAY);

for (let k = 0; k < COUNT; k++) {
  const { year, n } = numberOf(k), id = `INV-${year}-${pad(n)}`, anchor = id === 'INV-2026-0287', first2026 = daysBetween(FIRST, '2026-01-02');
  let receivedDate = nextWorkday(anchor ? '2026-12-09' : k < OLD ? addDays(FIRST, Math.floor(k * (first2026 - 4) / OLD)) : addDays('2026-01-02', Math.floor((k - OLD) * (span - first2026) / (COUNT - OLD - 1))));
  if (receivedDate > TODAY) receivedDate = TODAY;
  const older = k % 8 === 3 ? pick(['price', 'quantity', 'price', 'split']) : 'clean';
  let plan = RECENT[id] ?? (n > 270 && year === 2026 ? 'clean' : older);
  const vendor = anchor ? vendors[0] : plan === 'duplicate' ? null : (() => { const at = (k * 7 + int(0, 2)) % 24; return vendors[LONG_TERMS.has(id) ? at - (at % 4) + 2 : at]; })();
  if (plan === 'duplicate') { // the same bill, sent again with its number typed differently
    const original = invoices.find(i => i.id === 'INV-2026-0284');
    invoices.push({ ...structuredClone(original), id, vendorInvoiceNumber: original.vendorInvoiceNumber.toLowerCase().replace('-', ' '), receivedDate, stage: 'exception', lines: original.lines.map((l, i) => ({ ...l, id: `${id}-L${i + 1}` })) });
    continue;
  }
  const poYear = year === 2025 || n <= 93 ? 2025 : 2026, poId = `PO-${poYear}-${pad(year === 2025 ? n : n <= 93 ? n + 400 : n - 93)}`;
  const orderDate = [addDays(receivedDate, -int(24, 40)), poYear === 2025 ? '2025-12-30' : '9999'].sort()[0];
  const items = anchor ? [['Ergonomic task chair', 18000, 40], ['Height-adjustable desk', 42000, 10]] : (() => { const list = [...CATALOG[vendor.category]], out = []; for (let i = int(1, 3); i > 0; i--) { const [name, price] = list.splice(int(0, list.length - 1), 1)[0]; out.push([name, price, price > 100000 ? int(1, 8) : int(5, 60)]); } return out; })();
  if (plan === 'tolerance' || plan === 'just-over') items[0][1] = 10000;
  const lines = items.map(([description, unitPriceCents, quantity], i) => ({ id: `${poId}-L${i + 1}`, description, quantity, unitPriceCents }));
  purchaseOrders.push({ id: poId, vendorId: vendor.id, orderDate, buyerId: pick(FO).id, lines });
  const invoiceDate = anchor ? '2026-12-08' : addDays(receivedDate, -int(1, 3)), arrive = addDays(invoiceDate, -int(1, 5)), rcpt = date => `RCT-${date.slice(0, 4)}-${pad(receipts.filter(r => r.id.startsWith(`RCT-${date.slice(0, 4)}`)).length + 1)}`;
  const receive = (date, quantities) => { const kept = quantities.filter(l => l.quantityReceived > 0); if (kept.length) receipts.push({ id: rcpt(date), purchaseOrderId: poId, date, lines: kept }); };
  const got = lines.map((l, i) => ({ purchaseOrderLineId: l.id, quantityReceived: anchor && i === 1 ? 8 : plan === 'quantity' && i === 0 ? Math.max(1, l.quantity - int(1, Math.max(1, Math.floor(l.quantity / 5)))) : plan === 'not-received' && i === lines.length - 1 ? 0 : l.quantity }));
  if (plan === 'quantity' && got[0].quantityReceived === lines[0].quantity) { lines[0].quantity += 1; }
  if (plan === 'split') { const half = got.map(l => ({ ...l, quantityReceived: Math.floor(l.quantityReceived / 2) })); receive(addDays(arrive, -4), half); receive(arrive, got.map((l, i) => ({ ...l, quantityReceived: l.quantityReceived - half[i].quantityReceived }))); } else receive(arrive, got);
  const priced = (l, i) => (anchor && i === 0 ? 18900 : i > 0 ? l.unitPriceCents : plan === 'price' ? Math.round(l.unitPriceCents * pick([1.04, 1.06, 1.08])) : plan === 'tolerance' ? 10200 : plan === 'just-over' ? 10201 : k % 11 === 5 ? Math.round(l.unitPriceCents * 1.01) : l.unitPriceCents);
  const noPo = plan === 'missing-po';
  invoices.push({ id, vendorId: vendor.id, vendorInvoiceNumber: `${vendor.name.split(' ').map(w => w[0]).join('').replace(/[^A-Z]/g, '').slice(0, 2)}-${1000 + k * 3 + int(0, 2)}`, purchaseOrderId: noPo ? null : poId, invoiceDate, receivedDate, stage: STAGE[id] ?? 'approved',
    lines: lines.map((l, i) => ({ id: `${id}-L${i + 1}`, purchaseOrderLineId: noPo ? null : l.id, description: l.description, quantity: l.quantity, unitPriceCents: priced(l, i) })), settlement: null, resolutions: [] });
}

const data = { schemaVersion: 2, datasetVersion: '2026.12.2', demoToday: TODAY, settings: { priceTolerancePct: 2, currency: 'USD' }, people, vendors, purchaseOrders, receipts, invoices, payments, auditEntries, letters };
const REJECTED = new Set(['INV-2025-0259', 'INV-2026-0112', 'INV-2026-0188', 'INV-2026-0268']);
// Unpaid approved work is recent and on 45-day terms, so most of it is not overdue yet.
const UNPAID = { 'INV-2026-0272': 'scheduled', 'INV-2026-0271': 'approved', 'INV-2026-0270': 'scheduled', 'INV-2026-0269': 'approved', 'INV-2026-0267': 'scheduled', 'INV-2026-0266': 'approved', 'INV-2026-0264': 'on-hold', 'INV-2026-0263': 'on-hold', 'INV-2026-0238': 'approved' };
const PAID_ON = { 'INV-2026-0261': '2026-12-02', 'INV-2026-0262': '2026-12-01', 'INV-2026-0265': '2026-12-07' };
const REASONS = { price: 'Vendor agreed to the ordered price by phone.', quantity: 'Paying for what arrived; the vendor will bill the rest later.' };
let audits = 0; const payCount = {};
for (const invoice of invoices) {
  const vendor = vendors.find(v => v.id === invoice.vendorId), clerk = FO[invoices.indexOf(invoice) % 3], from = invoice.stage;
  const log = (date, minutes, person, action, fromStage, toStage, detail, reason = null) => auditEntries.push({ id: `AUD-${pad(++audits, 5)}`, invoiceId: invoice.id, at: `${date}T${pad(Math.floor(minutes / 60), 2)}:${pad(minutes % 60, 2)}:00Z`, personId: person.id, action, fromStage, toStage, reason, detail });
  const later = days => { const d = nextWorkday(addDays(invoice.receivedDate, days)); return d > TODAY ? TODAY : d; };
  log(invoice.receivedDate, 540 + int(0, 50), clerk, 'received', null, 'to-match', `Received from ${vendor.name}.`);
  if (from === 'to-match') continue;
  const found = matchInvoice(data, invoice).open;
  if (found.length) log(later(1) , 600 + int(0, 50), clerk, 'exception-raised', 'to-match', 'exception', [...new Set(found.map(e => e.title))].join(', ')); else log(later(1), 600 + int(0, 50), clerk, 'matched', 'to-match', 'awaiting-approval', 'Prices and quantities agree with the order and receipts.');
  if (from === 'exception') continue;
  if (REJECTED.has(invoice.id)) { invoice.stage = 'rejected'; log(later(3), 700 + int(0, 50), AM, 'rejected', found.length ? 'exception' : 'awaiting-approval', 'rejected', 'Invoice rejected.', 'Billed to the wrong company. The vendor will send a corrected invoice.'); continue; }
  if (found.length) {
    const at = `${later(2)}T10:30:00Z`, reason = REASONS[found[0].type];
    invoice.settlement = { type: 'matched-amount', amountCents: matchInvoice(data, invoice).matchedCents };
    invoice.resolutions = found.map(e => ({ exceptionId: e.id, how: 'matched-amount', reason, personId: clerk.id, at }));
    log(later(2), 630, clerk, 'matched-amount', 'exception', 'awaiting-approval', `Payable amount set to $${(invoice.settlement.amountCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}.`, reason);
  }
  if (from !== 'approved') continue;
  log(later(3), 780 + int(0, 90), AM, 'approved', 'awaiting-approval', 'approved', 'Approved for payment.');
  const state = UNPAID[invoice.id] ?? 'paid';
  if (state === 'approved') continue;
  const due = dueDate(invoice, vendor), last = discountDate(invoice, vendor), payable = invoice.settlement?.amountCents ?? matchInvoice(data, invoice).totalCents, roll = random();
  let date = last && roll < 0.7 && later(4) <= last ? later(4) : roll > 0.93 ? nextWorkday(addDays(due, int(2, 9))) : addDays(due, roll > 0.85 ? 0 : -int(1, 12));
  while ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = addDays(date, -1);
  if (state === 'paid' && date > TODAY) date = nextWorkday(later(9)) > TODAY ? TODAY : nextWorkday(later(9));
  if (state !== 'paid' && date < TODAY) date = nextWorkday(addDays(TODAY, int(0, 9)));
  date = PAID_ON[invoice.id] ?? date;
  const discount = discountCents(payable, date, last), y = date.slice(0, 4), number = (payCount[y] = (payCount[y] ?? 0) + 1);
  payments.push({ id: `PAY-${y}-${pad(number)}`, invoiceId: invoice.id, status: state, scheduledDate: date, paidDate: state === 'paid' ? date : null, amountCents: payable - discount, discountCents: discount, method: pick(['ACH', 'ACH', 'ACH', 'Check', 'Wire']) });
  log(later(3), 890 + int(0, 40), AM, 'payment-scheduled', 'approved', 'approved', `Payment scheduled for ${date}.`);
  if (state === 'on-hold') log(later(5), 640, AM, 'payment-held', 'approved', 'approved', 'Payment put on hold.', 'Waiting for the vendor to confirm new bank details.');
  if (state === 'paid') log(date, 960, AM, 'paid', 'approved', 'approved', 'Marked as paid.');
}
const paragraph = (text, bold = false) => ({ paragraphFormat: { styleName: 'Normal', afterSpacing: 8 }, inlines: text ? [{ text, characterFormat: { bold, fontSize: 11, fontFamily: 'Calibri' } }] : [] });
invoices.filter(i => i.settlement).slice(-4).forEach((invoice, i) => {
  const vendor = vendors.find(v => v.id === invoice.vendorId), m = matchInvoice(data, invoice), usd = c => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }), day = invoice.resolutions[0].at.slice(0, 10);
  const blocks = [paragraph('Alder & Finch Manufacturing', true), paragraph(`Payment adjustment for invoice ${invoice.vendorInvoiceNumber}`, true), paragraph(`Dear ${vendor.contactName},`), paragraph(`We checked invoice ${invoice.vendorInvoiceNumber} against ${invoice.purchaseOrderId} and our receipts. You billed ${usd(m.totalCents)}. We will pay ${usd(m.payableCents)}, which is ${usd(m.totalCents - m.payableCents)} less.`), ...m.exceptions.map(e => paragraph(e.detail)), paragraph('Please reply if your records differ.'), paragraph('Accounts Payable')];
  letters.push({ id: `LTR-${pad(i + 1, 2)}`, invoiceId: invoice.id, vendorId: vendor.id, name: `Payment adjustment ${invoice.vendorInvoiceNumber}`, sfdt: JSON.stringify({ sections: [{ sectionFormat: { pageWidth: 612, pageHeight: 792, leftMargin: 72, rightMargin: 72, topMargin: 72, bottomMargin: 72 }, blocks }] }), createdAt: day, updatedAt: day });
});

// Document numbers carry no year, because the dates around them move. Each kind has its own run of numbers.
const receiptAt = new Map(receipts.map((r, i) => [r.id, i + 1])), paymentAt = new Map(payments.map((p, i) => [p.id, i + 1]));
const NUMBER = {
  INV: (year, n) => 1000 + (year === 2025 ? n - 240 : n),
  PO: (year, n) => 5000 + (year === 2026 ? n + 93 : n > 400 ? n - 400 : n - 240), // follows its invoice: INV-1287 bills PO-5287
  RCT: (year, n, id) => 7000 + receiptAt.get(id), PAY: (year, n, id) => 9000 + paymentAt.get(id),
};
const file = JSON.parse(JSON.stringify(data).replace(/\b(INV|PO|RCT|PAY)-(\d{4})-(\d{4})/g, (id, kind, year, n) => `${kind}-${NUMBER[kind](Number(year), Number(n), id)}`));

const problem = validateData(file);
if (problem) { console.error(problem); process.exit(1); }
const pub = new URL('../public/', import.meta.url);
mkdirSync(new URL('data/', pub), { recursive: true });
writeFileSync(new URL('data/payables.json', pub), JSON.stringify(file));
const tally = list => list.reduce((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});
console.log({ invoices: invoices.length, stages: tally(invoices.map(i => i.stage)), payments: tally(payments.map(p => p.status)), audits, openExceptions: tally(invoices.filter(i => i.stage === 'exception').flatMap(i => matchInvoice(data, i).open.map(e => e.type))) });
