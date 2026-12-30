// The first draft of a vendor letter, as the Document Editor's SFDT text, with the figures from the match.
import { isoLabel, moneyCents } from './format.ts';
import { matchInvoice } from './matching.ts';
import type { Invoice, PayablesData } from './types.ts';

const paragraph = (text: string, bold = false) => ({ paragraphFormat: { styleName: 'Normal', afterSpacing: 8 }, inlines: text ? [{ text, characterFormat: { bold, fontSize: 11, fontFamily: 'Calibri' } }] : [] });

export function draftLetter(data: PayablesData, invoice: Invoice): { name: string; sfdt: string } {
  const vendor = data.vendors.find(v => v.id === invoice.vendorId)!, m = matchInvoice(data, invoice), number = invoice.vendorInvoiceNumber, checked = m.order ? `against ${m.order.id} and our receipts` : 'and could not find a purchase order for it', short = m.totalCents - m.payableCents;
  const findings = m.exceptions.filter(e => e.type !== 'returned').map(e => paragraph(e.detail)), open = m.open.some(e => e.type !== 'returned');
  const [subject, body, close] = invoice.stage === 'rejected' ? ['Rejected invoice', 'We have rejected this invoice and will not pay it.', 'Please send a corrected invoice if you still expect payment.']
    : short > 0 ? ['Payment adjustment', `You billed ${moneyCents(m.totalCents)}. We will pay ${moneyCents(m.payableCents)}, which is ${moneyCents(short)} less.`, 'Please reply if your records differ.']
      : open ? ['Invoice query', `You billed ${moneyCents(m.totalCents)}. We need your help with the points below before we can pay.`, 'Please reply with a correction or an explanation.']
        : ['Invoice confirmation', `You billed ${moneyCents(m.totalCents)}, and we have no open questions.`, 'Please reply if your records differ.'];
  const blocks = [paragraph('Alder & Finch Manufacturing', true), paragraph(`${subject} for invoice ${number}`, true), paragraph(isoLabel(data.demoToday)), paragraph(`Dear ${vendor.contactName},`), paragraph(`We checked invoice ${number} ${checked}. ${body}`), ...(subject === 'Invoice confirmation' ? [] : findings), paragraph(close), paragraph('Accounts Payable')];
  const base = `${subject} ${number}`, taken = new Set(data.letters.filter(l => l.vendorId === vendor.id).map(l => l.name.toLowerCase()));
  let name = base; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})`;
  return { name, sfdt: JSON.stringify({ sections: [{ sectionFormat: { pageWidth: 612, pageHeight: 792, leftMargin: 72, rightMargin: 72, topMargin: 72, bottomMargin: 72 }, blocks }] }) };
}
