import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { DropDownListComponent, type ChangeEventArgs } from '@syncfusion/ej2-react-dropdowns';
import { ToastComponent } from '@syncfusion/ej2-react-notifications';
import { Moon, ReceiptText, RotateCcw, Sun } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { LoadingState } from '../components/LoadingState.tsx';
import { ROLE_NAMES } from '../domain/commands.ts';
import { isoLabel } from '../domain/format.ts';
import type { Role } from '../domain/types.ts';
import { AppShell } from '../shell/AppShell.tsx';
import { href } from './basePath.ts';
import { PAGES } from './nav.ts';
import { KEPT_WHERE, NotifyContext, store, useSession } from './session.tsx';
import { useTheme } from './theme.tsx';

const OverviewPage = lazy(() => import('../pages/overview/OverviewPage.tsx'));
const InvoicesPage = lazy(() => import('../pages/invoices/InvoicesPage.tsx'));
const ApprovalsPage = lazy(() => import('../pages/approvals/ApprovalsPage.tsx'));
const PaymentsPage = lazy(() => import('../pages/payments/PaymentsPage.tsx'));
const DocumentsPage = lazy(() => import('../pages/documents/DocumentsPage.tsx'));
const ReportsPage = lazy(() => import('../pages/reports/ReportsPage.tsx'));
const HealthzPage = lazy(() => import('../pages/HealthzPage.tsx'));
const ROLES = (Object.keys(ROLE_NAMES) as Role[]).map(id => ({ id, name: ROLE_NAMES[id] }));

export function App() {
  const { pathname } = useLocation(), { ready } = useTheme(), healthz = pathname === '/healthz';
  useEffect(() => { if (ready || healthz) document.getElementById('app-boot')?.remove(); }, [ready, healthz]);
  if (healthz) return <Suspense fallback={<LoadingState label="Checking status…" />}><HealthzPage /></Suspense>;
  return <Workspace />;
}

function Workspace() {
  const session = useSession(), navigate = useNavigate(), location = useLocation(), { theme, ready, toggle } = useTheme(), toast = useRef<ToastComponent>(null), [resetting, setResetting] = useState(false);
  const page = PAGES.find(p => p.path === location.pathname) ?? PAGES[0], ThemeIcon = theme === 'dark' ? Sun : Moon;
  const notify = useCallback((content: string) => toast.current?.show({ content }), []);
  useEffect(() => { document.title = `${page.label} | Invoice Approval and Payment Tracker`; }, [page]);
  return (
    <NotifyContext value={notify}>
      <AppShell appName="Payables Tracker" appSubtitle="Invoice to payment" logo={<ReceiptText size={22} />} storageKey="invoice-approval-payment-tracker-nav-collapsed"
        items={PAGES.map(p => ({ id: p.id, label: p.label, icon: p.icon, href: href(p.path) }))} currentId={page.id}
        onNavigate={(id, event) => { event.preventDefault(); void navigate(PAGES.find(p => p.id === id)!.path); }}
        headerStart={<div className="app-asof">{session.data && <span>Today is {isoLabel(session.data.demoToday)}</span>}</div>}
        headerEnd={<>
          {ready && session.data && <div className="acting"><span id="acting-label" className="acting__label">Acting as</span><div className="acting__field">
            <DropDownListComponent id="acting-role" dataSource={ROLES} fields={{ text: 'name', value: 'id' }} value={session.role} htmlAttributes={{ 'aria-label': 'Acting as', title: 'Shows who can do what in this demo. It is not a sign-in.' }}
              change={(e: ChangeEventArgs) => { if (e.isInteracted) { store.setRole(e.value as Role); notify(`You are now acting as ${ROLE_NAMES[e.value as Role]}.`); } }} /></div></div>}
          <button type="button" className="app-shell-icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggle}><ThemeIcon size={20} aria-hidden="true" /></button>
          <button type="button" className="app-shell-icon-button" aria-label="Reset to demo data" title="Reset to demo data" onClick={() => setResetting(true)}><RotateCcw size={18} aria-hidden="true" /></button>
        </>}
        footer={<><p>{KEPT_WHERE}</p><p>Sample data. Built with Syncfusion.</p></>}>
        {session.notice && <div className="app-notice" role="status"><span>{session.notice}</span><ButtonComponent cssClass="e-flat e-small" onClick={store.dismissNotice}>Dismiss</ButtonComponent></div>}
        {session.status === 'error' ? <LoadFailed message={session.error!} /> : session.status === 'loading' || !ready ? <LoadingState label={`Loading ${page.label}…`} /> : (
          <Suspense key={page.id} fallback={<LoadingState label={`Loading ${page.label}…`} />}>
            <Routes>
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/approvals" element={<ApprovalsPage />} />
              <Route path="/payments" element={<PaymentsPage />} />
              <Route path="/documents" element={<DocumentsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="*" element={<OverviewPage />} />
            </Routes>
          </Suspense>
        )}
      </AppShell>
      <ConfirmDialog open={resetting} title="Reset to demo data?" confirmLabel="Reset data" onCancel={() => setResetting(false)} onConfirm={() => { store.resetDemo(); setResetting(false); notify('Demo data restored.'); }}>
        This removes every decision you made and its history. It cannot be undone.
      </ConfirmDialog>
      <ToastComponent ref={toast} position={{ X: 'Center', Y: 'Bottom' }} timeOut={5000} showCloseButton newestOnTop />
    </NotifyContext>
  );
}
function LoadFailed({ message }: { message: string }) {
  return <div className="app-empty" role="alert"><h1>Invoice data is unavailable</h1><p>{message}</p><ButtonComponent isPrimary onClick={() => void store.load()}>Retry</ButtonComponent></div>;
}
