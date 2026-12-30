import { createContext, use, useMemo, useRef } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { MultiSelectComponent, CheckBoxSelection, Inject as InjectSelect, type MultiSelectChangeEventArgs } from '@syncfusion/ej2-react-dropdowns';
import { ColumnDirective, ColumnsDirective, GridComponent, Inject, Page, Sort, type RecordClickEventArgs } from '@syncfusion/ej2-react-grids';
import { TextBoxComponent, type InputEventArgs } from '@syncfusion/ej2-react-inputs';
import { CalendarX, Clock } from 'lucide-react';
import { useScope, useSession } from '../../app/session.tsx';
import { FilterBar, FilterField } from '../../components/FilterBar.tsx';
import { ExceptionField, VendorField } from '../../components/ScopeFields.tsx';
import { Panel, StatusBadge } from '../../components/ui.tsx';
import { isoLabel, moneyCents, plural } from '../../domain/format.ts';
import { NO_FILTERS, STATUSES, filterInvoices, invoiceViews, type InvoiceView, type Status } from '../../domain/view.ts';
import { InvoiceReview } from './InvoiceReview.tsx';

interface Row { id: string; vendor: string; number: string; order: string; received: Date; due: Date; dueText: string; dueState: InvoiceView['dueState']; amount: number; amountText: string; status: Status; rank: number; problems: string }
const toRow = (v: InvoiceView): Row => ({ id: v.invoice.id, vendor: v.vendor.name, number: v.invoice.vendorInvoiceNumber, order: v.invoice.purchaseOrderId ?? 'None linked', received: new Date(`${v.invoice.receivedDate}T00:00:00`), due: new Date(`${v.due}T00:00:00`), dueText: isoLabel(v.due), dueState: v.dueState,
  amount: v.match.payableCents / 100, amountText: moneyCents(v.match.payableCents), status: v.status, rank: STATUSES.findIndex(s => s.id === v.status), problems: v.status === 'exception' ? [...new Set(v.match.open.map(e => e.title))].join(', ') : '' });

const Opened = createContext<{ id: string | null; open: (id: string) => void }>({ id: null, open: () => {} });
function IdCell(row: Row) { const { id, open } = use(Opened); return <span className="stacked-cell"><button type="button" className="text-link" aria-current={id === row.id ? 'true' : undefined} onClick={event => { event.stopPropagation(); open(row.id); }}>{row.id}</button><small>{row.number}</small><span className="narrow-only"><StatusBadge status={row.status} /></span></span>; }
const idTemplate = (row: Row) => <IdCell {...row} />;
const vendorTemplate = (row: Row) => <span className="stacked-cell"><strong>{row.vendor}</strong><small>{row.order}</small></span>;
const amountTemplate = (row: Row) => <span>{row.amountText}</span>;
const stageTemplate = (row: Row) => <span className="stacked-cell"><StatusBadge status={row.status} />{row.problems && <small>{row.problems}</small>}</span>;
const dueTemplate = (row: Row) => <span className={`due due--${row.dueState ?? 'none'}`}>{row.dueState === 'overdue' ? <CalendarX size={14} aria-label="Overdue" /> : row.dueState === 'soon' ? <Clock size={14} aria-label="Due soon" /> : null}{row.dueText}</span>;

const STAGE_OPTIONS = STATUSES.map(s => ({ id: s.id, name: s.label }));
const FIELDS = { text: 'name', value: 'id' };

export default function InvoicesPage() {
  const data = useSession().data!, { filters, selectedId, change } = useScope(data), all = invoiceViews(data), timer = useRef(0);
  const rows = useMemo(() => filterInvoices(all, filters).map(toRow), [all, filters]);
  const opened = useMemo(() => ({ id: selectedId, open: (id: string) => change({ selectedId: id }) }), [selectedId, change]);
  const changed = !!(filters.vendor || filters.exception || filters.statuses.length || filters.search), selected = all.find(v => v.invoice.id === selectedId);
  const search = (e: InputEventArgs) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => change({ search: e.value ?? '' }, true), 250); };
  const reset = () => { clearTimeout(timer.current); change({ ...NO_FILTERS }); };
  return (
    <div className="page">
      <div className="page-header"><h1>Invoices</h1><p>Check each invoice against its order and receipts, then settle what differs.</p></div>
      <FilterBar title="Find invoices" canReset={changed} onReset={reset}>
        <FilterField label="Search" htmlFor="invoice-search"><TextBoxComponent id="invoice-search" value={filters.search} placeholder="Invoice, vendor or order" showClearButton input={search} /></FilterField>
        <VendorField vendors={data.vendors} value={filters.vendor} onChange={vendor => change({ vendor })} />
        <FilterField label="Stage" htmlFor="stage-filter"><MultiSelectComponent id="stage-filter" dataSource={STAGE_OPTIONS} fields={FIELDS} value={filters.statuses} mode="CheckBox" showDropDownIcon placeholder="All stages" htmlAttributes={{ 'aria-label': 'Stage' }} change={(e: MultiSelectChangeEventArgs) => { if (e.isInteracted) change({ statuses: (e.value ?? []) as unknown as Status[] }); }}><InjectSelect services={[CheckBoxSelection]} /></MultiSelectComponent></FilterField>
        <ExceptionField value={filters.exception} onChange={exception => change({ exception })} />
      </FilterBar>
      <Panel title="Worklist" note={`${rows.length} of ${plural(all.length, 'invoice')}, most urgent stage first`}>
        {rows.length ? <Opened value={opened}><div style={{ minHeight: Math.min(rows.length, 12) * 72 + 95 }}>
          <GridComponent id="invoice-grid" dataSource={rows} allowPaging pageSettings={{ pageSize: 12, pageCount: 4 }} allowSorting allowSelection={false} allowTextWrap gridLines="Horizontal" recordClick={(e: RecordClickEventArgs) => { const row = e.rowData as Row | undefined; if (row?.id) opened.open(row.id); }}>
            <ColumnsDirective>
              <ColumnDirective field="id" headerText="Invoice" isPrimaryKey width="138" template={idTemplate} />
              <ColumnDirective field="vendor" headerText="Vendor" minWidth="110" template={vendorTemplate} hideAtMedia="(min-width: 480px)" />
              <ColumnDirective field="received" headerText="Received" type="date" format="MMM d, yyyy" width="124" hideAtMedia="(min-width: 1200px)" />
              <ColumnDirective field="due" headerText="Due" type="date" width="142" template={dueTemplate} hideAtMedia="(min-width: 768px)" />
              <ColumnDirective field="amount" headerText="Payable" width="118" textAlign="Right" template={amountTemplate} />
              <ColumnDirective field="rank" headerText="Stage" width="190" template={stageTemplate} hideAtMedia="(min-width: 640px)" />
            </ColumnsDirective>
            <Inject services={[Page, Sort]} />
          </GridComponent></div>
        </Opened> : <div className="app-empty"><h3>No invoice matches these filters</h3><p>Try another vendor or stage, or clear the search.</p><ButtonComponent onClick={reset}>Reset filters</ButtonComponent></div>}
      </Panel>
      {selected ? <InvoiceReview key={selected.invoice.id} data={data} view={selected} onOpen={opened.open} onClose={() => change({ selectedId: null })} /> : <p className="muted">Select an invoice to read the document beside its match.</p>}
    </div>
  );
}
