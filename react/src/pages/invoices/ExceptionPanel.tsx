import { useState } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { store, useNotify, useSession } from '../../app/session.tsx';
import { ReasonDialog } from '../../components/ReasonForm.tsx';
import { Panel, ToneBadge } from '../../components/ui.tsx';
import { ROLE_NAMES, type Result } from '../../domain/commands.ts';
import { moneyCents, plural } from '../../domain/format.ts';
import { duplicateOf, type MatchException } from '../../domain/matching.ts';
import type { PayablesData, Resolution } from '../../domain/types.ts';
import { statusInfo, type InvoiceView } from '../../domain/view.ts';
import { LinkOrderDialog } from './LinkOrderDialog.tsx';

const HOW: Record<Resolution['how'], string> = { 'matched-amount': 'Paying the matched amount', override: 'Accepted as billed', 'not-duplicate': 'Not a duplicate' };
type Open = { kind: 'matched' } | { kind: 'link' } | { kind: 'override' | 'not-duplicate'; exception: MatchException };

/** The button that was used is gone after a decision, so focus goes to the invoice heading. */
const focusReview = () => setTimeout(() => document.getElementById('review-title')?.focus({ preventScroll: true }), 350);

export function ExceptionPanel({ data, view, onOpen }: { data: PayablesData; view: InvoiceView; onOpen: (id: string) => void }) {
  const { invoice, match, status } = view, manager = useSession().role === 'ap-manager', notify = useNotify(), [dialog, setDialog] = useState<Open | null>(null), id = invoice.id;
  const differs = match.open.filter(e => e.type === 'price' || e.type === 'quantity'), active = status === 'exception', twin = match.open.some(e => e.type === 'duplicate') ? duplicateOf(data, invoice) : null, unreceived = match.open.some(e => e.type === 'not-received'), less = match.totalCents - match.matchedCents;
  const done = (result: Result & { ok: true }) => { setDialog(null); focusReview(); notify(result.invoice.stage === 'awaiting-approval' ? `${id} is ready for approval at ${moneyCents(result.invoice.settlement?.amountCents ?? match.totalCents)}.` : `Saved. ${id} still has an open exception.`); };
  const confirm = () => { const result = store.confirmMatch(id); focusReview(); notify(!result.ok ? Object.values(result.errors)[0] : result.invoice.stage === 'exception' ? `${plural(match.open.length, 'exception')} raised on ${id}.` : `${id} matches and is ready for approval.`); };
  const settled = invoice.resolutions.map(r => ({ r, e: match.exceptions.find(x => x.id === r.exceptionId) })).filter(x => x.e);
  const note = status === 'to-match' ? 'Not confirmed yet' : active ? `${plural(match.open.length, 'open exception')}` : settled.length ? 'All settled' : 'None';
  return (
    <Panel title="Exceptions" note={note} className="exceptions">
      {!match.open.length && !settled.length && <p className="muted">Prices and quantities agree with the order and receipts.</p>}
      {(match.open.length > 0 || settled.length > 0) && <ul className="exception-list">
        {match.open.map(e => <li key={e.id}><div><ToneBadge tone="warning" icon={TriangleAlert}>{e.title}</ToneBadge></div><p>{e.detail}</p>
          <div className="exception-actions">
            {e.type === 'missing-po' && status !== 'rejected' && <ButtonComponent cssClass="e-outline" onClick={() => setDialog({ kind: 'link' })}>Link purchase order</ButtonComponent>}
            {e.type === 'duplicate' && twin && <button type="button" className="text-link" onClick={() => onOpen(twin.id)}>Compare with {twin.id}</button>}
            {active && e.type === 'duplicate' && <ButtonComponent cssClass="e-outline" onClick={() => setDialog({ kind: 'not-duplicate', exception: e })}>Mark as not a duplicate</ButtonComponent>}
            {active && (e.type === 'price' || e.type === 'quantity' || e.type === 'not-received') && <ButtonComponent cssClass="e-outline" disabled={!manager} aria-describedby={manager ? undefined : 'role-note'} aria-label={`Accept as billed: ${e.title}`} onClick={() => setDialog({ kind: 'override', exception: e })}>Accept as billed</ButtonComponent>}
          </div></li>)}
        {settled.map(({ r, e }) => <li key={r.exceptionId}><div><ToneBadge tone="success" icon={CircleCheck}>{e!.title} settled</ToneBadge></div><p>{HOW[r.how]}. {r.reason}</p></li>)}
      </ul>}
      {active && differs.length > 0 && <div className="settle"><p>Pay only what was ordered and received: <strong>{moneyCents(match.matchedCents)}</strong>, {moneyCents(less)} less than billed.</p>
        <ButtonComponent isPrimary disabled={unreceived || match.matchedCents <= 0} onClick={() => setDialog({ kind: 'matched' })}>Pay matched amount</ButtonComponent>
        {unreceived && <p className="muted">Settle the line that was not received first.</p>}{!unreceived && match.matchedCents <= 0 && <p className="muted">Nothing is left to pay on this order.</p>}</div>}
      {active && !manager && match.open.some(e => e.type !== 'missing-po' && e.type !== 'duplicate' && e.type !== 'returned') && <p id="role-note" className="muted">Only the {ROLE_NAMES['ap-manager']} can accept a difference as billed. Change “Acting as” in the header to try it.</p>}
      {(status === 'to-match' || (active && !match.open.some(e => e.type !== 'returned'))) && <div className="settle"><p>{match.open.some(e => e.type !== 'returned') ? `Confirming sends this invoice to ${statusInfo('exception').label} with ${plural(match.open.length, 'open item')}.` : 'Confirming sends this invoice for approval.'}</p><ButtonComponent isPrimary onClick={confirm}>Confirm match</ButtonComponent></div>}
      {dialog?.kind === 'link' && <LinkOrderDialog data={data} invoice={invoice} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'matched' && <ReasonDialog title="Pay matched amount" confirmLabel={`Pay ${moneyCents(match.matchedCents)}`} placeholder="For example, two desks are still on back order" onClose={() => setDialog(null)} onDone={done} run={reason => store.payMatchedAmount({ invoiceId: id, reason })}
        intro={<><strong>{id}</strong> will be payable at {moneyCents(match.matchedCents)} instead of {moneyCents(match.totalCents)}. It then goes for approval; nothing is paid yet.</>} />}
      {dialog?.kind === 'override' && <ReasonDialog title="Accept as billed" confirmLabel="Accept as billed" placeholder="For example, the new price was agreed in writing" onClose={() => setDialog(null)} onDone={done} run={reason => store.overrideException({ invoiceId: id, exceptionId: dialog.exception.id, reason })} intro={dialog.exception.detail} />}
      {dialog?.kind === 'not-duplicate' && <ReasonDialog title="Mark as not a duplicate" confirmLabel="Not a duplicate" placeholder="For example, this bills a second delivery" onClose={() => setDialog(null)} onDone={done} run={reason => store.markNotDuplicate({ invoiceId: id, exceptionId: dialog.exception.id, reason })} intro={dialog.exception.detail} />}
    </Panel>
  );
}
