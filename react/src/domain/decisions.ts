// What the AP Manager decides, the payment steps, and vendor letters. Same rules as commands.ts: new changes or field errors, one audit entry.
import { NOT_FOUND, commit, fail, find, reasonError, type Actor, type Result } from './commands.ts';
import { isCalendarDate, isWeekend } from './dates.ts';
import { isoLabel, moneyCents } from './format.ts';
import { discountCents, discountDate, matchInvoice } from './matching.ts';
import type { Changes, Invoice, Letter, PayablesData, Payment, Stage } from './types.ts';

type Loaded = { data: PayablesData; invoice: Invoice };
const manager = (actor: Actor, what: string): Result | null => (actor.person.role === 'ap-manager' ? null : fail({ form: `Only the AP Manager can ${what}.` }));

/** Where a card may go on the board; the commands below check the same moves. Rejected is final. */
export const MOVES: Record<Stage, Stage[]> = { 'to-match': ['exception', 'awaiting-approval'], exception: ['awaiting-approval', 'rejected'], 'awaiting-approval': ['approved', 'exception', 'rejected'], approved: ['awaiting-approval'], rejected: ['rejected'] };

export function approve(baseline: PayablesData, changes: Changes, actor: Actor, id: string): Result {
  const denied = manager(actor, 'approve'), { data, invoice } = find(baseline, changes, id);
  if (denied) return denied;
  if (!invoice) return fail(NOT_FOUND);
  if (invoice.stage !== 'awaiting-approval') return fail({ form: 'Only an invoice awaiting approval can be approved.' });
  const match = matchInvoice(data, invoice);
  if (match.open.length) return fail({ form: 'Settle the open exceptions first.' });
  return commit(baseline, changes, invoice, { ...invoice, stage: 'approved' }, actor, 'approved', `Approved for payment at ${moneyCents(match.payableCents)}.`, null);
}

function decide(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; reason: string }, what: string, from: Stage[]): Result | (Loaded & { reason: string }) {
  const denied = manager(actor, what), { data, invoice } = find(baseline, changes, input.invoiceId), problem = reasonError(input.reason);
  if (denied) return denied;
  if (!invoice) return fail(NOT_FOUND);
  if (!from.includes(invoice.stage)) return fail({ form: 'This invoice is no longer at that stage.' });
  return problem ? fail({ reason: problem }) : { data, invoice, reason: input.reason.trim() };
}

/** Clears what was settled, so the match runs again. With nothing to find, the invoice waits as "returned". */
export function sendBack(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; reason: string }): Result {
  const step = decide(baseline, changes, actor, input, 'send an invoice back', ['awaiting-approval']);
  if ('ok' in step) return step;
  const { data, invoice, reason } = step, cleared: Invoice = { ...invoice, stage: 'exception', settlement: null, resolutions: [], returned: null };
  const returned = matchInvoice(data, cleared).open.length ? null : { reason, personId: actor.person.id, at: actor.at };
  return commit(baseline, changes, invoice, { ...cleared, returned }, actor, 'sent-back', 'Sent back to Exceptions. Earlier settlements were cleared.', reason);
}

export function reject(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; reason: string }): Result {
  const step = decide(baseline, changes, actor, input, 'reject', ['exception', 'awaiting-approval']);
  return 'ok' in step ? step : commit(baseline, changes, step.invoice, { ...step.invoice, stage: 'rejected' }, actor, 'rejected', 'Invoice rejected.', step.reason);
}

export function undoApproval(baseline: PayablesData, changes: Changes, actor: Actor, id: string): Result {
  const denied = manager(actor, 'undo an approval'), { data, invoice } = find(baseline, changes, id);
  if (denied) return denied;
  if (!invoice) return fail(NOT_FOUND);
  if (invoice.stage !== 'approved') return fail({ form: 'This invoice is not approved.' });
  if (paymentOf(data, id)) return fail({ form: 'A payment is already scheduled for this invoice.' });
  return commit(baseline, changes, invoice, { ...invoice, stage: 'awaiting-approval' }, actor, 'approval-undone', 'Approval undone.', null);
}

export const paymentOf = (data: PayablesData, invoiceId: string): Payment | null => data.payments.find(p => p.invoiceId === invoiceId) ?? null;
/** What paying on a date costs. */
export function paymentFigures(data: PayablesData, invoice: Invoice, date: string): { payableCents: number; discountCents: number; amountCents: number; lastDay: string | null } {
  const lastDay = discountDate(invoice, data.vendors.find(v => v.id === invoice.vendorId)!), payable = matchInvoice(data, invoice).payableCents, discount = discountCents(payable, date, lastDay);
  return { payableCents: payable, discountCents: discount, amountCents: payable - discount, lastDay };
}
export function dateError(data: PayablesData, date: string | null): string | null {
  return !isCalendarDate(date) ? `Choose a weekday, ${isoLabel(data.demoToday)} or later.` : date < data.demoToday ? `Choose ${isoLabel(data.demoToday)} or later.` : isWeekend(date) ? 'Choose a weekday. Banks do not pay at weekends.' : null;
}
const nextId = (prefix: string, ids: string[], width: number): string => `${prefix}${String(ids.filter(id => id.startsWith(prefix)).reduce((max, id) => Math.max(max, Number(id.slice(prefix.length))), 0) + 1).padStart(width, '0')}`;

export function schedulePayment(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; date: string | null; method: Payment['method'] }): Result {
  const denied = manager(actor, 'schedule a payment'), { data, invoice } = find(baseline, changes, input.invoiceId);
  if (denied) return denied;
  if (!invoice) return fail(NOT_FOUND);
  if (invoice.stage !== 'approved') return fail({ form: 'Only an approved invoice can be paid.' });
  if (paymentOf(data, invoice.id)) return fail({ form: 'This invoice already has a payment.' });
  const problem = dateError(data, input.date);
  if (problem) return fail({ date: problem });
  const date = input.date!, f = paymentFigures(data, invoice, date), id = nextId('PAY-', data.payments.map(p => p.id), 4);
  return commit(baseline, changes, invoice, invoice, actor, 'payment-scheduled', `${moneyCents(f.amountCents)} scheduled for ${isoLabel(date)}${f.discountCents ? `, after a ${moneyCents(f.discountCents)} discount` : ''}.`, null,
    { payment: { id, invoiceId: invoice.id, status: 'scheduled', scheduledDate: date, paidDate: null, amountCents: f.amountCents, discountCents: f.discountCents, method: input.method } });
}

function withPayment(baseline: PayablesData, changes: Changes, actor: Actor, invoiceId: string, what: string, status: Payment['status'], wrong: string): Result | (Loaded & { payment: Payment }) {
  const denied = manager(actor, what), { data, invoice } = find(baseline, changes, invoiceId), payment = paymentOf(data, invoiceId);
  if (denied) return denied;
  return !invoice || !payment ? fail(NOT_FOUND) : payment.status !== status ? fail({ form: wrong }) : { data, invoice, payment };
}
/** A new date recalculates the discount. */
const moved = (data: PayablesData, invoice: Invoice, payment: Payment, date: string): Payment => { const f = paymentFigures(data, invoice, date); return { ...payment, status: 'scheduled', scheduledDate: date, amountCents: f.amountCents, discountCents: f.discountCents }; };

export function reschedulePayment(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; date: string | null }): Result {
  const step = withPayment(baseline, changes, actor, input.invoiceId, 'reschedule a payment', 'scheduled', 'Only a scheduled payment can be moved.');
  if ('ok' in step) return step;
  const problem = dateError(step.data, input.date) ?? (input.date === step.payment.scheduledDate ? 'Choose a different date.' : null);
  if (problem) return fail({ date: problem });
  const payment = moved(step.data, step.invoice, step.payment, input.date!);
  return commit(baseline, changes, step.invoice, step.invoice, actor, 'payment-rescheduled', `Moved from ${isoLabel(step.payment.scheduledDate)} to ${isoLabel(payment.scheduledDate)}: ${moneyCents(payment.amountCents)}.`, null, { payment });
}
export function holdPayment(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; reason: string }): Result {
  const step = withPayment(baseline, changes, actor, input.invoiceId, 'hold a payment', 'scheduled', 'Only a scheduled payment can be held.'), problem = reasonError(input.reason);
  if ('ok' in step) return step;
  return problem ? fail({ reason: problem }) : commit(baseline, changes, step.invoice, step.invoice, actor, 'payment-held', 'Payment put on hold.', input.reason.trim(), { payment: { ...step.payment, status: 'on-hold' } });
}
export function releasePayment(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; date: string | null }): Result {
  const step = withPayment(baseline, changes, actor, input.invoiceId, 'release a payment', 'on-hold', 'This payment is not on hold.');
  if ('ok' in step) return step;
  const problem = dateError(step.data, input.date);
  if (problem) return fail({ date: problem });
  const payment = moved(step.data, step.invoice, step.payment, input.date!);
  return commit(baseline, changes, step.invoice, step.invoice, actor, 'payment-released', `Released: ${moneyCents(payment.amountCents)} on ${isoLabel(payment.scheduledDate)}.`, null, { payment });
}
export function markPaid(baseline: PayablesData, changes: Changes, actor: Actor, id: string): Result {
  const step = withPayment(baseline, changes, actor, id, 'mark an invoice as paid', 'scheduled', 'Only a scheduled payment can be marked as paid.');
  if ('ok' in step) return step;
  if (step.payment.scheduledDate !== step.data.demoToday) return fail({ form: `This payment is scheduled for ${isoLabel(step.payment.scheduledDate)}, not today.` });
  return commit(baseline, changes, step.invoice, step.invoice, actor, 'paid', `${moneyCents(step.payment.amountCents)} marked as paid.`, null, { payment: { ...step.payment, status: 'paid', paidDate: step.data.demoToday } });
}

export const LETTER_LIMIT = 500 * 1024;
/** Null when the name can be used in the vendor's folder. */
export function letterNameError(data: PayablesData, vendorId: string, name: string, id: string | null): string | null {
  const text = name.trim();
  if (text.length < 3 || text.length > 80) return 'Use a name of 3 to 80 characters.';
  if (/[\\/:*?"<>|]/.test(text)) return 'A name cannot contain \\ / : * ? " < > or |.';
  return data.letters.some(l => l.id !== id && l.vendorId === vendorId && l.name.toLowerCase() === text.toLowerCase()) ? 'This vendor already has a letter with that name.' : null;
}
export function saveLetter(baseline: PayablesData, changes: Changes, actor: Actor, input: { id: string | null; invoiceId: string; name: string; sfdt: string }): Result {
  const { data, invoice } = find(baseline, changes, input.invoiceId), known = data.letters.find(l => l.id === input.id);
  if (!invoice || (input.id && !known)) return fail({ form: 'This letter no longer exists.' });
  const problem = letterNameError(data, invoice.vendorId, input.name, input.id);
  if (problem) return fail({ name: problem });
  if (new TextEncoder().encode(input.sfdt).length > LETTER_LIMIT) return fail({ form: 'This letter is larger than 500 KB. Remove pictures or text, then save again.' });
  const id = known?.id ?? nextId('LTR-', [...baseline.letters, ...changes.letters].map(l => l.id).concat(changes.deletedLetters), 2), today = data.demoToday;
  const letter: Letter = { id, invoiceId: invoice.id, vendorId: invoice.vendorId, name: input.name.trim(), sfdt: input.sfdt, createdAt: known?.createdAt ?? today, updatedAt: today };
  return commit(baseline, changes, invoice, invoice, actor, 'letter-saved', `Letter “${letter.name}” saved.`, null, { letter });
}
export function renameLetter(baseline: PayablesData, changes: Changes, actor: Actor, input: { id: string; name: string }): Result {
  const { data } = find(baseline, changes, ''), letter = data.letters.find(l => l.id === input.id), invoice = data.invoices.find(i => i.id === letter?.invoiceId);
  if (!letter || !invoice) return fail({ form: 'This letter no longer exists.' });
  const problem = letterNameError(data, letter.vendorId, input.name, letter.id);
  return problem ? fail({ name: problem }) : commit(baseline, changes, invoice, invoice, actor, 'letter-renamed', `Letter “${letter.name}” renamed to “${input.name.trim()}”.`, null, { letter: { ...letter, name: input.name.trim(), updatedAt: data.demoToday } });
}
export function deleteLetter(baseline: PayablesData, changes: Changes, actor: Actor, id: string): Result {
  const { data } = find(baseline, changes, ''), letter = data.letters.find(l => l.id === id), invoice = data.invoices.find(i => i.id === letter?.invoiceId);
  return !letter || !invoice ? fail({ form: 'This letter no longer exists.' }) : commit(baseline, changes, invoice, invoice, actor, 'letter-deleted', `Letter “${letter.name}” deleted.`, null, { deletedLetter: id });
}
