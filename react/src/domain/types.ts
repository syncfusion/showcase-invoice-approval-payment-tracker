export type Role = 'finance-operations' | 'ap-manager';
export type Stage = 'to-match' | 'exception' | 'awaiting-approval' | 'approved' | 'rejected';
export type Terms = 'NET30' | 'NET45' | '2/10NET30';
export type PaymentStatus = 'scheduled' | 'on-hold' | 'paid';
export type ExceptionType = 'missing-po' | 'not-received' | 'quantity' | 'price' | 'duplicate' | 'returned';

export interface Person { id: string; name: string; role: Role }
export interface Vendor { id: string; name: string; category: string; terms: Terms; contactName: string; address: string }
export interface OrderLine { id: string; description: string; quantity: number; unitPriceCents: number }
export interface PurchaseOrder { id: string; vendorId: string; orderDate: string; buyerId: string; lines: OrderLine[] }
export interface Receipt { id: string; purchaseOrderId: string; date: string; lines: { purchaseOrderLineId: string; quantityReceived: number }[] }
export interface InvoiceLine { id: string; purchaseOrderLineId: string | null; description: string; quantity: number; unitPriceCents: number }
/** How one exception was settled. `exceptionId` is `<type>:<line id, or invoice>`. */
export interface Resolution { exceptionId: string; how: 'matched-amount' | 'override' | 'not-duplicate'; reason: string; personId: string; at: string }
export interface Invoice {
  id: string; vendorId: string; vendorInvoiceNumber: string; purchaseOrderId: string | null; invoiceDate: string; receivedDate: string;
  stage: Stage; lines: InvoiceLine[]; settlement: { type: 'matched-amount'; amountCents: number } | null; resolutions: Resolution[];
  /** Set when the AP Manager sends back an invoice whose match has nothing open; confirming the match clears it. */
  returned?: { reason: string; personId: string; at: string } | null;
}
export interface Payment { id: string; invoiceId: string; status: PaymentStatus; scheduledDate: string; paidDate: string | null; amountCents: number; discountCents: number; method: 'ACH' | 'Check' | 'Wire' }
export type AuditAction = 'received' | 'matched' | 'exception-raised' | 'po-linked' | 'matched-amount' | 'override' | 'not-duplicate' | 'approved' | 'rejected' | 'sent-back' | 'approval-undone' | 'payment-scheduled' | 'payment-rescheduled' | 'payment-held' | 'payment-released' | 'paid' | 'letter-saved' | 'letter-renamed' | 'letter-deleted';
export interface AuditEntry { id: string; invoiceId: string; at: string; personId: string; action: AuditAction; fromStage: Stage | null; toStage: Stage; reason: string | null; detail: string }
export interface Letter { id: string; invoiceId: string; vendorId: string; name: string; sfdt: string; createdAt: string; updatedAt: string }
export interface PayablesData {
  schemaVersion: 2; datasetVersion: string; demoToday: string; settings: { priceTolerancePct: number; currency: 'USD' };
  people: Person[]; vendors: Vendor[]; purchaseOrders: PurchaseOrder[]; receipts: Receipt[]; invoices: Invoice[]; payments: Payment[]; auditEntries: AuditEntry[]; letters: Letter[];
}
/** A visitor's edits: whole replaced or added records, deleted letters, and the audit entries they added. */
export interface Changes { invoices: Invoice[]; payments: Payment[]; letters: Letter[]; deletedLetters: string[]; auditEntries: AuditEntry[] }
export const NO_CHANGES: Changes = { invoices: [], payments: [], letters: [], deletedLetters: [], auditEntries: [] };
