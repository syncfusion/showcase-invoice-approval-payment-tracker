import { createContext, use, useMemo, useState } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { CheckBoxSelection, Inject as InjectSelect, MultiSelectComponent, type MultiSelectChangeEventArgs } from '@syncfusion/ej2-react-dropdowns';
import { ColumnDirective, ColumnsDirective, GridComponent, Inject, Page, Sort } from '@syncfusion/ej2-react-grids';
import { CalendarX, Clock } from 'lucide-react';
import { useNotify, useScope, useSession } from '../../app/session.tsx';
import { BarsChart } from '../../components/BarsChart.tsx';
import { FilterBar, FilterField } from '../../components/FilterBar.tsx';
import { VendorField } from '../../components/ScopeFields.tsx';
import { Panel, StatusBadge } from '../../components/ui.tsx';
import { compactMoney, isoLabel, moneyCents, plural } from '../../domain/format.ts';
import { cashDue, isOpen, isUnpaidApproved, sumPayable } from '../../domain/metrics.ts';
import { STATUSES, filterInvoices, invoiceViews, type InvoiceView, type Status } from '../../domain/view.ts';
import { PaymentDialog } from './PaymentDialog.tsx';

const PAYABLE: Status[] = ['approved', 'on-hold', 'scheduled', 'paid'], OPTIONS = STATUSES.filter(s => PAYABLE.includes(s.id)).map(s => ({ id: s.id, name: s.label }));
interface Row { id: string; vendor: string; due: Date; dueText: string; dueState: InvoiceView['dueState']; payable: number; discount: number | null; pay: number | null; date: Date | null; dateText: string; status: Status; rank: number }
const toRow = (v: InvoiceView): Row => ({ id: v.invoice.id, vendor: v.vendor.name, due: new Date(`${v.due}T00:00:00`), dueText: isoLabel(v.due), dueState: v.dueState, payable: v.match.payableCents / 100, discount: v.payment ? v.payment.discountCents / 100 : null, pay: v.payment ? v.payment.amountCents / 100 : null, date: v.payment ? new Date(`${v.payment.paidDate ?? v.payment.scheduledDate}T00:00:00`) : null, dateText: v.payment ? isoLabel(v.payment.paidDate ?? v.payment.scheduledDate) : 'Not scheduled', status: v.status, rank: PAYABLE.indexOf(v.status) });
const Manage = createContext<(id: string) => void>(() => {});
function ManageCell(row: Row) { const open = use(Manage); return <button type="button" className="e-btn e-outline e-small" aria-label={`${row.status === 'paid' ? 'View' : 'Manage'} payment for ${row.id}`} onClick={() => open(row.id)}>{row.status === 'paid' ? 'View' : row.status === 'approved' ? 'Schedule' : 'Manage'}</button>; }
const manageTemplate = (row: Row) => <ManageCell {...row} />;
const idTemplate = (row: Row) => <span className="stacked-cell"><strong>{row.id}</strong><small>{row.vendor}</small><span className="narrow-only"><StatusBadge status={row.status} /></span></span>;
const dueTemplate = (row: Row) => <span className={`due due--${row.dueState ?? 'none'}`}>{row.dueState === 'overdue' ? <CalendarX size={14} aria-label="Overdue" /> : row.dueState === 'soon' ? <Clock size={14} aria-label="Due soon" /> : null}{row.dueText}</span>;
const payTemplate = (row: Row) => (row.pay === null ? <span className="muted">Not scheduled</span> : <span className="match-value"><b>{moneyCents(Math.round(row.pay * 100))}</b><small>{row.status === 'paid' ? 'Paid' : 'For'} {row.dateText}</small></span>);
const statusTemplate = (row: Row) => <StatusBadge status={row.status} />;

export default function PaymentsPage() {
  const data = useSession().data!, notify = useNotify(), { filters, selectedId, change } = useScope(data), [openId, setOpenId] = useState<string | null>(null), all = invoiceViews(data), statuses = filters.statuses.filter(s => PAYABLE.includes(s));
  const rows = useMemo(() => filterInvoices(all.filter(v => PAYABLE.includes(v.status)), { ...filters, exception: null, statuses }).filter(v => !selectedId || v.invoice.id === selectedId), [all, filters, selectedId]);
  const grid = useMemo(() => rows.map(toRow).sort((a, b) => a.rank - b.rank), [rows]);
  const unpaid = rows.filter(isUnpaidApproved), inScope = all.filter(v => (!filters.vendor || v.vendor.id === filters.vendor) && (!selectedId || v.invoice.id === selectedId)), waiting = inScope.filter(v => isOpen(v) && !isUnpaidApproved(v));
  const due = useMemo(() => cashDue(data, unpaid).map(b => ({ ...b, amount: b.cents / 100, tip: `${b.label}: ${moneyCents(b.cents)}, ${plural(b.count, 'invoice')}` })), [data, rows]);
  const changed = !!(filters.vendor || statuses.length || selectedId), reset = () => change({ vendor: null, statuses: [], selectedId: null }), opened = all.find(v => v.invoice.id === openId);
  return (
    <div className="page">
      <div className="page-header"><h1>Payments</h1><p>Schedule approved invoices in time for their due date or discount. No money moves in this demo.</p></div>
      <FilterBar title="Show" canReset={changed} onReset={reset} chips={selectedId ? [{ label: 'Invoice', value: selectedId, onRemove: () => change({ selectedId: null }) }] : []}>
        <VendorField vendors={data.vendors} value={filters.vendor} onChange={vendor => change({ vendor })} />
        <FilterField label="Payment status" size="wide" htmlFor="status-filter"><MultiSelectComponent id="status-filter" dataSource={OPTIONS} fields={{ text: 'name', value: 'id' }} value={statuses} mode="CheckBox" showDropDownIcon placeholder="All statuses" htmlAttributes={{ 'aria-label': 'Payment status' }} change={(e: MultiSelectChangeEventArgs) => { if (e.isInteracted) change({ statuses: (e.value ?? []) as unknown as Status[] }); }}><InjectSelect services={[CheckBoxSelection]} /></MultiSelectComponent></FilterField>
      </FilterBar>
      <Panel title="Cash due by week" note="Payable amounts of approved, unpaid invoices, by due date">
        <BarsChart id="cash-chart" label="Cash due by week" rows={due} x="label" series={[{ field: 'amount', tip: 'tip', name: 'Due', fill: c => c.neutral }]} colour={c => due.map(b => (b.tone === 'danger' ? c.danger : b.tone === 'warning' ? c.warning : c.neutral))} axis={compactMoney} height={240} />
        <ul className="tone-key"><li><i className="is-danger" />Overdue</li><li><i className="is-warning" />Due this week</li><li><i className="is-neutral" />Later</li></ul>
      </Panel>
      <Panel title="Invoices to pay" note={<span className="sum-line"><span>Unpaid <strong>{moneyCents(sumPayable(unpaid))}</strong></span><span>Not yet approved <strong>{moneyCents(sumPayable(waiting))}</strong>, {plural(waiting.length, 'invoice')}</span><span>Open payables <strong>{moneyCents(sumPayable(unpaid) + sumPayable(waiting))}</strong></span></span>}>
        {grid.length ? <Manage value={setOpenId}><div style={{ minHeight: Math.min(grid.length, 12) * 58 + 96 }}><GridComponent id="payment-grid" dataSource={grid} allowPaging pageSettings={{ pageSize: 12, pageCount: 4 }} allowSorting allowSelection={false} gridLines="Horizontal">
          <ColumnsDirective>
            <ColumnDirective field="id" headerText="Invoice" isPrimaryKey minWidth="150" template={idTemplate} />
            <ColumnDirective field="due" headerText="Due" type="date" width="142" template={dueTemplate} hideAtMedia="(min-width: 768px)" />
            <ColumnDirective field="payable" headerText="Payable" type="number" format="C2" width="130" textAlign="Right" hideAtMedia="(min-width: 1100px)" />
            <ColumnDirective field="discount" headerText="Discount" type="number" format="C2" width="110" textAlign="Right" hideAtMedia="(min-width: 1200px)" />
            <ColumnDirective field="pay" headerText="Payment" width="150" textAlign="Right" template={payTemplate} hideAtMedia="(min-width: 640px)" />
            <ColumnDirective field="rank" headerText="Status" width="130" template={statusTemplate} hideAtMedia="(min-width: 640px)" />
            <ColumnDirective headerText="Action" width="116" allowSorting={false} template={manageTemplate} />
          </ColumnsDirective><Inject services={[Page, Sort]} /></GridComponent></div></Manage>
          : <div className="app-empty"><h3>{selectedId && waiting.length ? 'This invoice is not approved yet' : 'No payment matches these filters'}</h3><p>{selectedId && waiting.length ? 'Approve it in the Approval Queue, then schedule its payment here.' : 'Try another vendor or status.'}</p><ButtonComponent onClick={reset}>Reset filters</ButtonComponent></div>}
      </Panel>
      {opened && <PaymentDialog data={data} view={opened} onClose={() => setOpenId(null)} onDone={message => { setOpenId(null); notify(message); }} />}
    </div>
  );
}
