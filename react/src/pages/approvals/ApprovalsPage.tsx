import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { ColumnDirective, ColumnsDirective, KanbanComponent, type CardClickEventArgs, type DialogEventArgs, type DragEventArgs } from '@syncfusion/ej2-react-kanban';
import { store, useNotify, useScope, useSession } from '../../app/session.tsx';
import { FilterBar } from '../../components/FilterBar.tsx';
import { ExceptionField, VendorField } from '../../components/ScopeFields.tsx';
import { daysBetween } from '../../domain/dates.ts';
import { MOVES } from '../../domain/decisions.ts';
import { isoLabel, moneyCents, plural } from '../../domain/format.ts';
import type { PayablesData, Stage } from '../../domain/types.ts';
import { filterInvoices, invoiceViews, statusInfo, type InvoiceView } from '../../domain/view.ts';
import { CardDialog, DecisionDialog, type Decision } from './CardDialog.tsx';

const COLUMNS: Stage[] = ['to-match', 'exception', 'awaiting-approval', 'approved', 'rejected'], REJECTED_DAYS = 30;
interface Card { id: string; stage: Stage; vendor: string; number: string; amount: string; due: string; overdue: boolean; problems: string; waiting: string }
const cardTemplate = (c: Card) => <div className="e-card-content queue-item"><div className="queue-item__row"><strong>{c.id}</strong><strong>{c.amount}</strong></div><p>{c.vendor}</p><p className="muted">{c.number}</p>{c.problems && <p className="queue-item__problem">{c.problems}</p>}<p className={c.overdue ? 'due due--overdue' : 'muted'}>{c.due}</p><p className="muted">{c.waiting}</p></div>;

/** Approved cards leave once a payment is scheduled; rejected ones after 30 days. */
function boardViews(data: PayablesData): (InvoiceView & { since: string })[] {
  const last = new Map<string, string>();
  for (const a of data.auditEntries) if (a.toStage !== a.fromStage) last.set(a.invoiceId, a.at.slice(0, 10));
  return invoiceViews(data).filter(v => !v.payment).map(v => ({ ...v, since: last.get(v.invoice.id) ?? v.invoice.receivedDate })).filter(v => v.invoice.stage !== 'rejected' || daysBetween(v.since, data.demoToday) <= REJECTED_DAYS);
}

export default function ApprovalsPage() {
  const data = useSession().data!, notify = useNotify(), { filters, selectedId, change } = useScope(data), [drawn, setDrawn] = useState(false), [openId, setOpenId] = useState<string | null>(null), [decision, setDecision] = useState<{ kind: Decision; id: string } | null>(null), views = useMemo(() => boardViews(data), [data]);
  const shown = useMemo(() => (filterInvoices(views, { ...filters, statuses: [] }) as typeof views).filter(v => !selectedId || v.invoice.id === selectedId), [views, filters, selectedId]);
  const cards = useMemo(() => shown.map((v): Card => { const days = daysBetween(v.since, data.demoToday); return { id: v.invoice.id, stage: v.invoice.stage, vendor: v.vendor.name, number: v.invoice.vendorInvoiceNumber, amount: moneyCents(v.match.payableCents), overdue: v.dueState === 'overdue', due: v.status === 'rejected' ? 'Will not be paid' : `${v.dueState === 'overdue' ? 'Overdue since' : 'Due'} ${isoLabel(v.due)}`, problems: v.status === 'exception' ? [...new Set(v.match.open.map(e => e.title))].join(', ') : '', waiting: days ? `${plural(days, 'day')} in this stage` : 'Moved today' }; }), [shown, data.demoToday]);

  /** Every move, from the board or the dialog, ends here. Moves that need a reason ask for it first. */
  const move = (id: string, from: Stage, to: Stage): void => {
    if (from === to) return;
    if (to === 'rejected' || (from === 'awaiting-approval' && to === 'exception')) { const allowed = store.person().role === 'ap-manager'; if (allowed) setDecision({ kind: to === 'rejected' ? 'reject' : 'send-back', id }); else notify(`Only the AP Manager can ${to === 'rejected' ? 'reject' : 'send an invoice back'}. The card stays where it was.`); return; }
    if (from === 'to-match' || from === 'exception') {
      const clean = !invoiceViews(store.getState().data!).find(v => v.invoice.id === id)!.match.open.some(e => e.type !== 'returned');
      if (clean !== (to === 'awaiting-approval')) { notify(clean ? `${id} matches, so it goes to Awaiting approval, not Exceptions.` : `${id} still has something to settle. Open the invoice to settle it first.`); return; }
    }
    const result = to === 'approved' ? store.approve(id) : from === 'approved' ? store.undoApproval(id) : store.confirmMatch(id);
    notify(result.ok ? `${id} moved to ${statusInfo(result.invoice.stage).label}.` : `${Object.values(result.errors)[0]} The card stays where it was.`);
  };
  // The Kanban never edits a card itself: the drop is cancelled, the store decides, and the board follows the store.
  const mover = useRef(move); mover.current = move;
  const drop = (e: DragEventArgs) => { e.cancel = true; const card = e.data[0] as unknown as Card, from = store.getState().data!.invoices.find(i => i.id === card.id)!.stage; if (MOVES[from].includes(card.stage)) setTimeout(() => mover.current(card.id, from, card.stage), 0); };
  const openCard = (e: CardClickEventArgs | DialogEventArgs) => { e.cancel = true; setOpenId(String(e.data.id)); };
  // Cards are not selectable, so the Kanban's own Enter key does nothing.
  const openByKey = (e: KeyboardEvent) => { const id = (e.target as HTMLElement).closest('.e-card') === e.target ? (e.target as HTMLElement).dataset.id : null; if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpenId(id); } };
  const opened = views.find(v => v.invoice.id === openId), deciding = views.find(v => v.invoice.id === decision?.id), changed = !!(filters.vendor || filters.exception || selectedId);
  return (
    <div className="page">
      <div className="page-header"><h1>Approval Queue</h1><p>Drag a card to move it, or open it to decide. Settle exceptions first; only the AP Manager approves, sends back or rejects.</p></div>
      <FilterBar title="Show" canReset={changed} onReset={() => change({ vendor: null, exception: null, selectedId: null })} chips={selectedId ? [{ label: 'Invoice', value: selectedId, onRemove: () => change({ selectedId: null }) }] : []}>
        <VendorField vendors={data.vendors} value={filters.vendor} onChange={vendor => change({ vendor })} />
        <ExceptionField value={filters.exception} onChange={exception => change({ exception })} />
      </FilterBar>
      {!cards.length && <div className="app-empty"><h3>No open invoice matches these filters</h3><p>It may already be scheduled or paid. Try Payments, or reset the filters.</p><ButtonComponent onClick={() => change({ vendor: null, exception: null, selectedId: null })}>Reset filters</ButtonComponent></div>}
      <div className={`board-scroll ${drawn ? '' : 'is-drawing'}`} hidden={!cards.length} onKeyDown={openByKey}><div><KanbanComponent id="approval-board" dataSource={cards} keyField="stage" height="calc(100vh - 300px)" cardSettings={{ headerField: 'id', template: cardTemplate, selectionType: 'None' }} dataBound={() => requestAnimationFrame(() => setDrawn(true))} dragStop={drop} cardClick={openCard} cardDoubleClick={e => { e.cancel = true; }} dialogOpen={openCard}>
        <ColumnsDirective>{COLUMNS.map(id => <ColumnDirective key={id} keyField={id} headerText={statusInfo(id).label} showItemCount transitionColumns={MOVES[id]} allowDrag={id !== 'rejected'} />)}</ColumnsDirective>
      </KanbanComponent></div></div>
      {opened && !decision && <CardDialog view={opened} onClose={() => setOpenId(null)} onMove={to => { const from = opened.invoice.stage; setOpenId(null); move(opened.invoice.id, from, to); }} />}
      {deciding && <DecisionDialog kind={decision!.kind} view={deciding} onClose={() => setDecision(null)} onDone={stage => { notify(`${decision!.id} moved to ${statusInfo(stage).label}.`); setDecision(null); }} />}
    </div>
  );
}
