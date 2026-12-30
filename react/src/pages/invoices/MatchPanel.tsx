import { useMemo } from 'react';
import { ColumnDirective, ColumnsDirective, GridComponent } from '@syncfusion/ej2-react-grids';
import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { Panel, ToneBadge } from '../../components/ui.tsx';
import { count, isoLabel, moneyCents } from '../../domain/format.ts';
import { varianceLabel } from '../../domain/matching.ts';
import type { InvoiceView } from '../../domain/view.ts';

interface Row { id: string; item: string; ordered: string | null; orderedPrice: string; received: string | null; billed: string; billedPrice: string; quantityBad: boolean; priceTone: 'bad' | 'watch' | null; notes: { tone: 'success' | 'warning' | 'danger'; text: string }[] }
const ItemCell = (r: Row) => <span className="match-item"><strong>{r.item}</strong>{r.ordered !== null && <small className="narrow-only">Ordered {r.ordered} at {r.orderedPrice}, received {r.received}</small>}{r.notes.map(n => <ToneBadge key={n.text} tone={n.tone} icon={n.tone === 'success' ? CircleCheck : n.tone === 'warning' ? Clock : CircleAlert}>{n.text}</ToneBadge>)}</span>;
const OrderedCell = (r: Row) => <span className="match-value">{r.ordered === null ? <small>No order</small> : <><b>{r.ordered}</b><small>at {r.orderedPrice}</small></>}</span>;
const ReceivedCell = (r: Row) => <span className="match-value">{r.received === null ? <small>Unknown</small> : <b className={r.quantityBad ? 'is-bad' : ''}>{r.received}</b>}</span>;
const BilledCell = (r: Row) => <span className="match-value"><b className={r.quantityBad ? 'is-bad' : ''}>{r.billed}</b><small>at <span className={r.priceTone ? `is-${r.priceTone}` : ''}>{r.billedPrice}</span></small></span>;

export function MatchPanel({ view, tolerance }: { view: InvoiceView; tolerance: number }) {
  const { match, invoice } = view;
  const rows = useMemo(() => match.lines.map((l): Row => {
    const notes: Row['notes'] = [], short = l.line.quantity - l.available;
    if (l.overPrice) notes.push({ tone: 'danger', text: `Price ${varianceLabel(l.variance!, tolerance)}` }); else if (l.variance && l.variance > 0) notes.push({ tone: 'warning', text: `Price ${varianceLabel(l.variance, tolerance)}, within ${tolerance}%` });
    if (l.notReceived) notes.push({ tone: 'danger', text: 'Not received' }); else if (l.overQuantity) notes.push({ tone: 'danger', text: `${count(short)} more than received` });
    if (l.order && !notes.length) notes.push({ tone: 'success', text: 'Match' });
    return { id: l.line.id, item: l.line.description, ordered: l.order && count(l.order.quantity), orderedPrice: l.order ? moneyCents(l.order.unitPriceCents) : '', received: l.order && count(l.received), billed: count(l.line.quantity), billedPrice: moneyCents(l.line.unitPriceCents), quantityBad: l.overQuantity || l.notReceived, priceTone: l.overPrice ? 'bad' : l.variance && l.variance > 0 ? 'watch' : null, notes };
  }), [match, tolerance]);
  const less = match.totalCents - match.matchedCents;
  return (
    <Panel title="Match" note={match.order ? `${match.order.id}, ordered ${isoLabel(match.order.orderDate)}` : 'No purchase order linked'}>
      <GridComponent id="match-grid" dataSource={rows} allowSelection={false} allowTextWrap gridLines="Horizontal">
        <ColumnsDirective>
          <ColumnDirective field="id" isPrimaryKey visible={false} />
          <ColumnDirective field="item" headerText="Item" template={ItemCell} minWidth="100" />
          <ColumnDirective field="ordered" headerText="Ordered" template={OrderedCell} textAlign="Right" width="94" hideAtMedia="(min-width: 640px)" />
          <ColumnDirective field="received" headerText="Received" template={ReceivedCell} textAlign="Right" width="94" hideAtMedia="(min-width: 640px)" />
          <ColumnDirective field="billed" headerText="Billed" template={BilledCell} textAlign="Right" width="100" />
        </ColumnsDirective>
      </GridComponent>
      <dl className="totals"><dt>Billed</dt><dd>{moneyCents(match.totalCents)}</dd>
        {less > 0 && match.order && <><dt>Matched to order and receipts</dt><dd>{moneyCents(match.matchedCents)}</dd></>}
        <dt className="is-strong">{invoice.settlement ? 'Payable, matched amount' : 'Payable'}</dt><dd className="is-strong">{moneyCents(match.payableCents)}</dd></dl>
    </Panel>
  );
}
