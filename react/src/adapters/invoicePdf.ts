// A one-page vendor invoice as a PDF, with no library: built-in Helvetica and uncompressed text, so tests can read it back.
// Made from the record when it is opened, so the paper always has the same dates as the screen.
import { TERMS_NAMES, dueDate } from '../domain/matching.ts';
import type { PayablesData } from '../domain/types.ts';

const usd = (cents: number): string => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const long = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const escape = (text: string): string => text.replace(/[\\()]/g, '\\$&');
// Helvetica advance widths (per 1000) for the characters right-aligned text uses.
const WIDTH: Record<string, number> = { ',': 278, '.': 278, $: 556, ' ': 278, '-': 333 };
const widthOf = (text: string, size: number): number => [...text].reduce((w, c) => w + (WIDTH[c] ?? 556), 0) * size / 1000;
const INKS = ['0.09 0.36 0.60', '0.35 0.20 0.55', '0.10 0.42 0.42', '0.45 0.25 0.15', '0.20 0.27 0.40', '0.50 0.12 0.35'];

interface TextStyle { size?: number; bold?: boolean; fill?: string; right?: boolean }
export function invoicePdf(data: PayablesData, invoiceId: string): Uint8Array<ArrayBuffer> {
  const invoice = data.invoices.find(i => i.id === invoiceId)!, ink = data.vendors.findIndex(v => v.id === invoice.vendorId), vendor = data.vendors[ink], terms = TERMS_NAMES[vendor.terms], due = dueDate(invoice, vendor);
  const out: string[] = [], colour = INKS[ink % INKS.length];
  const text = (x: number, y: number, value: string, { size = 10, bold = false, fill = '0.13 0.16 0.22', right = false }: TextStyle = {}) => out.push(`BT ${fill} rg /F${bold ? 2 : 1} ${size} Tf ${(right ? x - widthOf(value, size) * (bold ? 1.04 : 1) : x).toFixed(2)} ${y} Td (${escape(value)}) Tj ET`);
  const rule = (y: number, weight = 0.6, tone = '0.80 0.83 0.88') => out.push(`${tone} RG ${weight} w 50 ${y} m 562 ${y} l S`);
  const muted = { fill: '0.40 0.45 0.53', size: 9 };
  out.push(`${colour} rg 0 780 612 12 re f`);
  text(50, 732, vendor.name, { size: 18, bold: true, fill: colour });
  vendor.address.split(', ').forEach((part, i, all) => { if (i === 0) text(50, 714, part, muted); if (i === 1) text(50, 702, all.slice(1).join(', '), muted); });
  text(562, 730, 'INVOICE', { size: 22, bold: true, right: true });
  const facts = [['Invoice number', invoice.vendorInvoiceNumber], ['Invoice date', long(invoice.invoiceDate)], ['Due date', long(due)], ['Terms', terms], ['Purchase order', invoice.purchaseOrderId ?? 'Not stated']];
  facts.forEach(([label, value], i) => { text(340, 690 - i * 16, label, muted); text(440, 690 - i * 16, value, { bold: i === 0 }); });
  text(50, 660, 'Bill to', muted); text(50, 645, 'Alder & Finch Manufacturing', { bold: true }); text(50, 632, 'Accounts Payable'); text(50, 619, '400 Foundry Way, Columbus, OH');
  let y = 580;
  out.push(`${colour} rg 50 ${y - 7} 512 22 re f`);
  const head = { size: 9, bold: true, fill: '1 1 1' };
  text(58, y, 'Description', head); text(370, y, 'Quantity', { ...head, right: true }); text(460, y, 'Unit price', { ...head, right: true }); text(554, y, 'Amount', { ...head, right: true });
  for (const line of invoice.lines) {
    y -= 26;
    text(58, y, line.description); text(370, y, line.quantity.toLocaleString('en-US'), { right: true }); text(460, y, usd(line.unitPriceCents), { right: true }); text(554, y, usd(line.quantity * line.unitPriceCents), { right: true });
    rule(y - 9);
  }
  y -= 36;
  text(460, y, 'Total due', { size: 12, bold: true, right: true });
  text(554, y, usd(invoice.lines.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0)), { size: 12, bold: true, right: true });
  text(50, 90, `Questions about this invoice? Contact ${vendor.contactName}.`, muted);
  text(50, 76, 'Sample document with fictional companies and amounts. Not a real invoice.', muted);
  const stream = out.join('\n'), objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title (Invoice ${escape(invoice.vendorInvoiceNumber)}) /Author (${escape(vendor.name)}) >>`,
  ];
  let body = '%PDF-1.4\n'; const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const start = body.length;
  const file = `${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  // One byte per character: names and addresses here are plain Latin text.
  return Uint8Array.from(file, c => c.charCodeAt(0));
}
