// Moves the demo forward by whole weeks, so its "today" is the most recent Tuesday. Weekdays, discount dates and
// payment days keep lining up. Only named date fields move: names, reasons, letters and other text never do.
import { addDays, daysBetween } from './dates.ts';
import type { PayablesData } from './types.ts';

/** Whole weeks from the fixture's own today to a date, never below zero. */
export const weeksSince = (baseToday: string, date: string): number => Math.max(0, Math.floor(daysBetween(baseToday, date) / 7));

export function rollData(data: PayablesData, weeks: number): PayablesData {
  if (!weeks) return data;
  const day = (iso: string) => addDays(iso, weeks * 7), moment = (at: string) => day(at.slice(0, 10)) + at.slice(10);
  return {
    ...data, demoToday: day(data.demoToday),
    purchaseOrders: data.purchaseOrders.map(o => ({ ...o, orderDate: day(o.orderDate) })),
    receipts: data.receipts.map(r => ({ ...r, date: day(r.date) })),
    invoices: data.invoices.map(i => ({ ...i, invoiceDate: day(i.invoiceDate), receivedDate: day(i.receivedDate), resolutions: i.resolutions.map(r => ({ ...r, at: moment(r.at) })) })),
    payments: data.payments.map(p => ({ ...p, scheduledDate: day(p.scheduledDate), paidDate: p.paidDate && day(p.paidDate) })),
    // The fixture's scheduling entries name their date in the text.
    auditEntries: data.auditEntries.map(a => ({ ...a, at: moment(a.at), detail: a.action === 'payment-scheduled' ? a.detail.replace(/\d{4}-\d{2}-\d{2}/g, day) : a.detail })),
    letters: data.letters.map(l => ({ ...l, createdAt: day(l.createdAt), updatedAt: day(l.updatedAt) })),
  };
}
