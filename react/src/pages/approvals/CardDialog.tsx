import { useNavigate } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { store, useSession } from '../../app/session.tsx';
import { AppDialog } from '../../components/AppDialog.tsx';
import { ReasonDialog } from '../../components/ReasonForm.tsx';
import { StatusBadge } from '../../components/ui.tsx';
import { isoLabel, moneyCents } from '../../domain/format.ts';
import type { Stage } from '../../domain/types.ts';
import type { InvoiceView } from '../../domain/view.ts';

export type Decision = 'reject' | 'send-back';
interface Step { to: Stage; label: string; manager: boolean; primary?: boolean }
/** Every allowed board move, as a button. */
function steps({ invoice, match }: InvoiceView): Step[] {
  const clean = !match.open.some(e => e.type !== 'returned'), reject: Step = { to: 'rejected', label: `Reject ${moneyCents(match.totalCents)} invoice`, manager: true };
  switch (invoice.stage) {
    case 'to-match': return [clean ? { to: 'awaiting-approval', label: 'Confirm match', manager: false, primary: true } : { to: 'exception', label: 'Move to Exceptions', manager: false, primary: true }];
    case 'exception': return [...(clean ? [{ to: 'awaiting-approval' as const, label: 'Confirm match', manager: false, primary: true }] : []), reject];
    case 'awaiting-approval': return [{ to: 'approved', label: `Approve ${moneyCents(match.payableCents)}`, manager: true, primary: true }, { to: 'exception', label: 'Send back', manager: true }, reject];
    case 'approved': return [{ to: 'awaiting-approval', label: 'Undo approval', manager: true }];
    default: return [];
  }
}

export function CardDialog({ view, onClose, onMove }: { view: InvoiceView; onClose: () => void; onMove: (to: Stage) => void }) {
  const { invoice, vendor, match } = view, navigate = useNavigate(), manager = useSession().role === 'ap-manager', list = steps(view), blocked = !manager && list.some(s => s.manager);
  return (
    <AppDialog title={`${invoice.id}, ${vendor.name}`} width={560} onClose={onClose}>
      <div className="card-dialog">
        <div><StatusBadge status={view.status} /></div>
        <dl className="facts"><dt>Vendor invoice</dt><dd>{invoice.vendorInvoiceNumber}</dd><dt>Purchase order</dt><dd>{invoice.purchaseOrderId ?? 'None linked'}</dd><dt>Due</dt><dd>{isoLabel(view.due)}</dd>{match.payableCents !== match.totalCents && <><dt>Billed</dt><dd>{moneyCents(match.totalCents)}</dd></>}<dt className="is-strong">Payable</dt><dd className="is-strong">{moneyCents(match.payableCents)}</dd></dl>
        {match.open.map(e => <p key={e.id}><strong>{e.title}.</strong> {e.detail}</p>)}
        {invoice.resolutions.length > 0 && <p className="muted">Settled: “{invoice.resolutions.at(-1)!.reason}”</p>}
        {blocked && <p id="queue-role-note" className="muted">Only the AP Manager can approve, send back, reject or undo. Change “Acting as” in the header to try it.</p>}
        <div className="dialog-actions dialog-actions--wrap">{list.map(s => <ButtonComponent key={s.label} type="button" isPrimary={!!s.primary} cssClass={s.primary ? '' : 'e-outline'} disabled={s.manager && !manager} aria-describedby={s.manager && !manager ? 'queue-role-note' : undefined} onClick={() => onMove(s.to)}>{s.label}</ButtonComponent>)}
          <ButtonComponent type="button" cssClass="e-outline" onClick={() => { onClose(); void navigate(`/invoices?invoice=${invoice.id}`); }}>Review invoice and match</ButtonComponent></div>
      </div>
    </AppDialog>
  );
}

export function DecisionDialog({ kind, view, onClose, onDone }: { kind: Decision; view: InvoiceView; onClose: () => void; onDone: (stage: Stage) => void }) {
  const id = view.invoice.id, amount = moneyCents(view.match.totalCents), done = (r: { invoice: { stage: Stage } }) => onDone(r.invoice.stage);
  return kind === 'reject'
    ? <ReasonDialog title="Reject invoice" danger confirmLabel={`Reject ${id}, ${amount}`} placeholder="For example, billed to the wrong company" intro={<><strong>{id}</strong> from {view.vendor.name} will not be paid. This is final: the vendor has to send a new invoice.</>} run={reason => store.reject({ invoiceId: id, reason })} onClose={onClose} onDone={done} />
    : <ReasonDialog title="Send back" confirmLabel={`Send back ${id}`} placeholder="For example, check the second delivery" intro={<><strong>{id}</strong> returns to Exceptions. Anything already settled is cleared and the match runs again.</>} run={reason => store.sendBack({ invoiceId: id, reason })} onClose={onClose} onDone={done} />;
}
