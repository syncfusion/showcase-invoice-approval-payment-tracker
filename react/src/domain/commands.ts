// Every change a visitor can make to an invoice. A command returns the new changes or field errors, never both, and writes one audit entry.
import { moneyCents } from './format.ts';
import { EXCEPTION_NAMES, matchInvoice } from './matching.ts';
import type { AuditAction, Changes, Invoice, Letter, PayablesData, Payment, Person, Role, Stage } from './types.ts';
import { applyChanges } from './view.ts';

export type Result = { ok: true; changes: Changes; invoice: Invoice } | { ok: false; errors: Record<string, string> };
/** Who is acting, and when. */
export interface Actor { person: Person; at: string }
export const ROLE_NAMES: Record<Role, string> = { 'finance-operations': 'Finance Operations', 'ap-manager': 'AP Manager' };
export const REASON_MIN = 10, REASON_MAX = 500;

export const fail = (errors: Record<string, string>): Result => ({ ok: false, errors });
export function reasonError(text: string): string | null {
  const length = text.trim().length;
  return length < REASON_MIN ? `Give a reason of at least ${REASON_MIN} characters.` : length > REASON_MAX ? `Keep the reason to ${REASON_MAX} characters.` : null;
}

/** The one place edits are written: the replaced records and exactly one audit entry. */
export function commit(baseline: PayablesData, changes: Changes, before: Invoice, after: Invoice, actor: Actor, action: AuditAction, detail: string, reason: string | null, more: { payment?: Payment; letter?: Letter; deletedLetter?: string } = {}): Result {
  const put = <T extends { id: string }>(list: T[], item: T | undefined) => (item ? [...list.filter(x => x.id !== item.id), item] : list);
  const id = `AUD-${String(baseline.auditEntries.length + changes.auditEntries.length + 1).padStart(5, '0')}`;
  const entry = { id, invoiceId: after.id, at: actor.at, personId: actor.person.id, action, fromStage: before.stage, toStage: after.stage, reason, detail };
  return { ok: true, invoice: after, changes: { invoices: after === before ? changes.invoices : put(changes.invoices, after), payments: put(changes.payments, more.payment), letters: more.deletedLetter ? changes.letters.filter(l => l.id !== more.deletedLetter) : put(changes.letters, more.letter),
    deletedLetters: more.deletedLetter ? [...changes.deletedLetters, more.deletedLetter] : changes.deletedLetters, auditEntries: [...changes.auditEntries, entry] } };
}
export const find = (baseline: PayablesData, changes: Changes, id: string) => { const data = applyChanges(baseline, changes); return { data, invoice: data.invoices.find(i => i.id === id) ?? null }; };
/** An invoice leaves Exceptions as soon as nothing is open. */
const settle = (data: PayablesData, invoice: Invoice): Invoice => ({ ...invoice, stage: matchInvoice(replaced(data, invoice), invoice).open.length ? 'exception' : 'awaiting-approval' });
const replaced = (data: PayablesData, invoice: Invoice): PayablesData => ({ ...data, invoices: data.invoices.map(i => (i.id === invoice.id ? invoice : i)) });
const EDITABLE: Stage[] = ['to-match', 'exception'];
export const NOT_FOUND = { form: 'This invoice no longer exists.' }, CLOSED = { form: 'This invoice has already left matching.' };

export function confirmMatch(baseline: PayablesData, changes: Changes, actor: Actor, id: string): Result {
  const { data, invoice } = find(baseline, changes, id);
  if (!invoice) return fail(NOT_FOUND);
  // A returned invoice, or one whose last exception went away with another invoice, is confirmed from Exceptions.
  const open = matchInvoice(data, invoice).open.filter(e => e.type !== 'returned');
  if (invoice.stage !== 'to-match' && !(invoice.stage === 'exception' && !open.length)) return fail(CLOSED);
  return open.length ? commit(baseline, changes, invoice, { ...invoice, stage: 'exception' }, actor, 'exception-raised', open.map(e => EXCEPTION_NAMES[e.type]).join(', '), null)
    : commit(baseline, changes, invoice, { ...invoice, stage: 'awaiting-approval', returned: null }, actor, 'matched', 'Prices and quantities agree with the order and receipts.', null);
}

export function linkPurchaseOrder(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; purchaseOrderId: string }): Result {
  const { data, invoice } = find(baseline, changes, input.invoiceId);
  if (!invoice) return fail(NOT_FOUND);
  if (!EDITABLE.includes(invoice.stage)) return fail(CLOSED);
  if (invoice.purchaseOrderId) return fail({ form: 'A purchase order is already linked.' });
  const order = data.purchaseOrders.find(o => o.id === input.purchaseOrderId);
  if (!order) return fail({ purchaseOrderId: 'Choose a purchase order.' });
  if (order.vendorId !== invoice.vendorId) return fail({ purchaseOrderId: 'This order belongs to another vendor.' });
  const biller = data.invoices.find(i => i.id !== invoice.id && i.stage !== 'rejected' && i.purchaseOrderId === order.id);
  if (biller) return fail({ purchaseOrderId: `${biller.id} already bills this order.` });
  const lines = invoice.lines.map(l => ({ ...l, purchaseOrderLineId: order.lines.find(o => o.description === l.description)?.id ?? null }));
  const missing = lines.find(l => !l.purchaseOrderLineId);
  if (missing) return fail({ purchaseOrderId: `${order.id} has no line for "${missing.description}". Choose another order.` });
  const linked = { ...invoice, purchaseOrderId: order.id, lines };
  return commit(baseline, changes, invoice, settle(data, linked), actor, 'po-linked', `${order.id} linked. The match ran again.`, null);
}

export function payMatchedAmount(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; reason: string }): Result {
  const { data, invoice } = find(baseline, changes, input.invoiceId);
  if (!invoice) return fail(NOT_FOUND);
  if (invoice.stage !== 'exception') return fail(CLOSED);
  const match = matchInvoice(data, invoice), covered = match.open.filter(e => e.type === 'price' || e.type === 'quantity');
  if (!covered.length) return fail({ form: 'There is no price or quantity difference to settle.' });
  if (match.open.some(e => e.type === 'not-received')) return fail({ form: 'Settle the line that was not received first.' });
  if (match.matchedCents <= 0) return fail({ form: 'Nothing on this invoice matches, so there is no amount to pay.' });
  const problem = reasonError(input.reason);
  if (problem) return fail({ reason: problem });
  const reason = input.reason.trim(), resolutions = [...invoice.resolutions, ...covered.map(e => ({ exceptionId: e.id, how: 'matched-amount' as const, reason, personId: actor.person.id, at: actor.at }))];
  const after = settle(data, { ...invoice, settlement: { type: 'matched-amount', amountCents: match.matchedCents }, resolutions });
  return commit(baseline, changes, invoice, after, actor, 'matched-amount', `Payable amount set to ${moneyCents(match.matchedCents)}, ${moneyCents(match.totalCents - match.matchedCents)} less than billed.`, reason);
}

function resolveOne(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; exceptionId: string; reason: string }, how: 'override' | 'not-duplicate'): Result {
  const { data, invoice } = find(baseline, changes, input.invoiceId);
  if (!invoice) return fail(NOT_FOUND);
  if (invoice.stage !== 'exception') return fail(CLOSED);
  const exception = matchInvoice(data, invoice).open.find(e => e.id === input.exceptionId);
  if (!exception) return fail({ form: 'This exception is already settled.' });
  if ((how === 'not-duplicate') !== (exception.type === 'duplicate')) return fail({ form: 'This exception is settled another way.' });
  if (exception.type === 'returned') return fail({ form: 'Confirm the match to settle this.' });
  if (exception.type === 'missing-po') return fail({ form: 'Link a purchase order to settle this.' });
  const problem = reasonError(input.reason);
  if (problem) return fail({ reason: problem });
  const reason = input.reason.trim(), after = settle(data, { ...invoice, resolutions: [...invoice.resolutions, { exceptionId: exception.id, how, reason, personId: actor.person.id, at: actor.at }] });
  return commit(baseline, changes, invoice, after, actor, how, how === 'override' ? `${exception.title} accepted. ${exception.detail}` : 'Marked as not a duplicate.', reason);
}
export function overrideException(baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; exceptionId: string; reason: string }): Result {
  if (actor.person.role !== 'ap-manager') return fail({ form: 'Only the AP Manager can override an exception.' });
  return resolveOne(baseline, changes, actor, input, 'override');
}
export const markNotDuplicate = (baseline: PayablesData, changes: Changes, actor: Actor, input: { invoiceId: string; exceptionId: string; reason: string }): Result => resolveOne(baseline, changes, actor, input, 'not-duplicate');
