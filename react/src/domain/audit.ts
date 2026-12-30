import { isoLabel } from './format.ts';
import type { AuditAction } from './types.ts';
/** Shipped entries hold plain dates and names that end in a full stop. */
export const readable = (detail: string): string => detail.replace(/\d{4}-\d{2}-\d{2}/g, isoLabel).replace(/\.\.$/, '.');
export const ACTION_NAMES: Record<AuditAction, string> = { received: 'Received', matched: 'Match confirmed', 'exception-raised': 'Exception raised', 'po-linked': 'Purchase order linked', 'matched-amount': 'Matched amount accepted', override: 'Accepted as billed', 'not-duplicate': 'Marked as not a duplicate', approved: 'Approved', rejected: 'Rejected', 'sent-back': 'Sent back', 'approval-undone': 'Approval undone',
  'payment-scheduled': 'Payment scheduled', 'payment-rescheduled': 'Payment moved', 'payment-held': 'Payment held', 'payment-released': 'Payment released', paid: 'Paid', 'letter-saved': 'Letter saved', 'letter-renamed': 'Letter renamed', 'letter-deleted': 'Letter deleted' };
