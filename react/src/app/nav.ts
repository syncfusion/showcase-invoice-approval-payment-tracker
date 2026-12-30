import { Banknote, ChartColumn, FolderOpen, LayoutDashboard, ListChecks, ReceiptText, type LucideIcon } from 'lucide-react';

export interface Page { id: string; path: string; label: string; icon: LucideIcon }
export const PAGES: Page[] = [
  { id: 'overview', path: '/', label: 'Overview', icon: LayoutDashboard },
  { id: 'invoices', path: '/invoices', label: 'Invoices', icon: ReceiptText },
  { id: 'approvals', path: '/approvals', label: 'Approval Queue', icon: ListChecks },
  { id: 'payments', path: '/payments', label: 'Payments', icon: Banknote },
  { id: 'documents', path: '/documents', label: 'Documents', icon: FolderOpen },
  { id: 'reports', path: '/reports', label: 'Reports', icon: ChartColumn },
];
