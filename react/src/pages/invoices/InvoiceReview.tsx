// One invoice: the paper on one side, its match, exceptions and history on the other.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { FilePenLine, ListChecks, X } from 'lucide-react';
import { DocumentPane } from '../../components/pdf/DocumentPane.tsx';
import { Panel, StatusBadge } from '../../components/ui.tsx';
import { isoLabel, moneyCents } from '../../domain/format.ts';
import { TERMS_NAMES, discountDate } from '../../domain/matching.ts';
import type { PayablesData } from '../../domain/types.ts';
import type { InvoiceView } from '../../domain/view.ts';
import { ExceptionPanel } from './ExceptionPanel.tsx';
import { HistoryPanel } from './HistoryPanel.tsx';
import { MatchPanel } from './MatchPanel.tsx';

const WIDE = '(min-width: 1025px)';
function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => { const media = matchMedia(WIDE), sync = () => setWide(media.matches); media.addEventListener('change', sync); addEventListener('resize', sync); return () => { media.removeEventListener('change', sync); removeEventListener('resize', sync); }; }, []);
  return wide;
}

export function InvoiceReview({ data, view, onOpen, onClose }: { data: PayablesData; view: InvoiceView; onOpen: (id: string) => void; onClose: () => void }) {
  const { invoice, vendor, match, status, due, dueState } = view, title = useRef<HTMLHeadingElement>(null), wide = useWide(), [shown, setShown] = useState<'match' | 'document'>('match'), navigate = useNavigate(), lastDay = discountDate(invoice, vendor);
  // Focus moves to the invoice that was just opened, and the page follows it.
  // Go to the invoice once the lists on the page have their rows, or it would jump as they draw. Two seconds at most.
  useEffect(() => {
    const drawn = () => ['#invoice-grid', '#match-grid'].every(id => { const grid = document.querySelector(id); return !grid || !!grid.querySelector('.e-row'); }), until = performance.now() + 2000;
    let timer = 0;
    const go = () => { if (!drawn() && performance.now() < until) { timer = window.setTimeout(go, 40); return; } title.current?.focus({ preventScroll: true }); title.current?.closest('section')?.scrollIntoView({ block: 'start' }); };
    timer = window.setTimeout(go, 50);
    return () => clearTimeout(timer);
  }, []);
  return (
    <section className="review" aria-labelledby="review-title">
      <div className="review__head">
        <div><h2 id="review-title" className="review__title" ref={title} tabIndex={-1}>{invoice.id}, {vendor.name}</h2>
          <div className="review__meta"><StatusBadge status={status} /><span>Vendor number {invoice.vendorInvoiceNumber}</span><span>{TERMS_NAMES[vendor.terms]}</span><span>{status === 'paid' ? `Paid ${isoLabel(view.payment!.paidDate!)}` : `${dueState === 'overdue' ? 'Overdue since' : 'Due'} ${isoLabel(due)}`}</span>{lastDay && lastDay >= data.demoToday && status !== 'paid' && status !== 'rejected' && <span>2% discount until {isoLabel(lastDay)}</span>}</div></div>
        <div className="review__amount"><strong>{moneyCents(match.payableCents)}</strong><span>{invoice.settlement ? `Payable, of ${moneyCents(match.totalCents)} billed` : 'Payable amount'}</span></div>
        <div className="page-actions">{(status === 'exception' || status === 'awaiting-approval' || status === 'to-match' || status === 'approved') && <ButtonComponent cssClass="e-outline icon-button" onClick={() => void navigate(`/approvals?invoice=${invoice.id}`)}><ListChecks size={16} aria-hidden="true" />Open in approval queue</ButtonComponent>}
          <ButtonComponent cssClass="e-outline icon-button" onClick={() => void navigate(`/documents?letterFor=${invoice.id}`)}><FilePenLine size={16} aria-hidden="true" />Create vendor letter</ButtonComponent>
          <ButtonComponent cssClass="e-flat icon-button" onClick={onClose}><X size={16} aria-hidden="true" />Close invoice</ButtonComponent></div>
      </div>
      {!wide && <div className="review__switch" role="group" aria-label="Show"><ButtonComponent cssClass="e-outline" aria-pressed={shown === 'match'} onClick={() => setShown('match')}>Match</ButtonComponent><ButtonComponent cssClass="e-outline" aria-pressed={shown === 'document'} onClick={() => setShown('document')}>Document</ButtonComponent></div>}
      <div className="review__body review__body--both">
        {(wide || shown === 'document') && <Panel title="Invoice document" note={`${invoice.vendorInvoiceNumber}, dated ${isoLabel(invoice.invoiceDate)}`}><DocumentPane invoiceId={invoice.id} /></Panel>}
        {(wide || shown === 'match') && <div className="match-stack"><MatchPanel view={view} tolerance={data.settings.priceTolerancePct} /><ExceptionPanel data={data} view={view} onOpen={onOpen} /><HistoryPanel data={data} invoiceId={invoice.id} /></div>}
      </div>
    </section>
  );
}
