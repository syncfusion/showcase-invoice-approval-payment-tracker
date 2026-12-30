// One payment: schedule, move, hold, release or mark as paid. Figures follow the chosen date.
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { DatePickerComponent, type RenderDayCellEventArgs } from '@syncfusion/ej2-react-calendars';
import { DropDownListComponent } from '@syncfusion/ej2-react-dropdowns';
import { store, useSession } from '../../app/session.tsx';
import { AppDialog } from '../../components/AppDialog.tsx';
import { ReasonDialog } from '../../components/ReasonForm.tsx';
import { Field, FieldError, commitTyping, isoOf, localDate } from '../../components/forms.tsx';
import { StatusBadge } from '../../components/ui.tsx';
import type { Result } from '../../domain/commands.ts';
import { nextWorkday } from '../../domain/dates.ts';
import { dateError, paymentFigures } from '../../domain/decisions.ts';
import { DATE_FORMAT, isoLabel, moneyCents } from '../../domain/format.ts';
import type { PayablesData, Payment } from '../../domain/types.ts';
import type { InvoiceView } from '../../domain/view.ts';

interface Props { data: PayablesData; view: InvoiceView; onClose: () => void; onDone: (message: string) => void }
const greyWeekends = (e: RenderDayCellEventArgs) => { if (e.date && e.date.getDay() % 6 === 0) e.isDisabled = true; };

export function PaymentDialog(props: Props) {
  const [step, setStep] = useState<'main' | 'hold' | 'paid'>('main'), { view, onClose, onDone } = props, id = view.invoice.id, amount = moneyCents(view.payment?.amountCents ?? 0);
  if (step === 'hold') return <ReasonDialog title="Hold payment" confirmLabel="Hold payment" placeholder="For example, waiting for new bank details" intro={<>The payment of {amount} for <strong>{id}</strong> will not go out until it is released.</>} run={reason => store.holdPayment({ invoiceId: id, reason })} onClose={onClose} onDone={() => onDone(`Payment for ${id} is on hold.`)} />;
  if (step === 'paid') return <PaidDialog id={id} amount={amount} vendor={view.vendor.name} onClose={onClose} onDone={onDone} />;
  return <AppDialog title={`${id}, ${view.vendor.name}`} width={520} onClose={onClose}><PaymentForm {...props} onStep={setStep} /></AppDialog>;
}

function PaidDialog({ id, amount, vendor, onClose, onDone }: { id: string; amount: string; vendor: string; onClose: () => void; onDone: (message: string) => void }) {
  const [error, setError] = useState(''), save = () => { const r = store.markPaid(id); if (r.ok) onDone(`${id} is marked as paid: ${amount}.`); else setError(Object.values(r.errors)[0]); };
  return <AppDialog title="Mark as paid?" width={440} onClose={onClose}><p className="dialog-text">This records that {vendor} was paid {amount} today for <strong>{id}</strong>. It only changes the status: no money moves. It cannot be undone.</p><FieldError id="paid-error" message={error} /><div className="dialog-actions"><ButtonComponent type="button" onClick={onClose}>Cancel</ButtonComponent><ButtonComponent type="button" isPrimary onClick={save}>{`Mark ${amount} as paid`}</ButtonComponent></div></AppDialog>;
}

function PaymentForm({ data, view, onClose, onDone, onStep }: Props & { onStep: (step: 'hold' | 'paid') => void }) {
  const { invoice, payment, status } = view, navigate = useNavigate(), manager = useSession().role === 'ap-manager', method = useRef<DropDownListComponent>(null), [errors, setErrors] = useState<Record<string, string>>({}), today = data.demoToday;
  const [date, setDate] = useState<string | null>(() => (payment && payment.scheduledDate >= today ? payment.scheduledDate : nextWorkday(today)));
  const figures = paymentFigures(data, invoice, date && !dateError(data, date) ? date : today), editable = status !== 'paid', lastDay = figures.lastDay, late = !!date && date > view.due;
  function save(event: FormEvent) {
    event.preventDefault(); commitTyping();
    const result: Result = status === 'approved' ? store.schedulePayment({ invoiceId: invoice.id, date, method: (method.current?.value ?? 'ACH') as Payment['method'] }) : status === 'on-hold' ? store.releasePayment({ invoiceId: invoice.id, date }) : store.reschedulePayment({ invoiceId: invoice.id, date });
    if (result.ok) onDone(`${moneyCents(figures.amountCents)} for ${invoice.id} is scheduled for ${isoLabel(date!)}.`); else { setErrors(result.errors); document.getElementById('payment-date')?.focus(); }
  }
  return (
    <form className="dialog-form" onSubmit={save} noValidate>
      <div><StatusBadge status={status} /></div>
      {editable && <Field id="payment-date" label="Payment date" error={errors.date}><DatePickerComponent id="payment-date" value={date ? localDate(date) : undefined} min={localDate(today)} format={DATE_FORMAT} strictMode={false} enabled={manager} showClearButton={false} renderDayCell={greyWeekends} htmlAttributes={{ 'aria-label': 'Payment date' }} change={e => { setDate(isoOf(e.value)); setErrors({}); }} /></Field>}
      {status === 'approved' && <Field id="payment-method" label="Method"><DropDownListComponent id="payment-method" ref={method} dataSource={['ACH', 'Check', 'Wire']} value="ACH" enabled={manager} htmlAttributes={{ 'aria-label': 'Method' }} /></Field>}
      <dl className="facts" aria-live="polite"><dt>Payable</dt><dd>{moneyCents(figures.payableCents)}</dd>
        {(lastDay || !!payment?.discountCents) && <><dt>Discount{lastDay && editable ? `, if paid by ${isoLabel(lastDay)}` : ''}</dt><dd>{moneyCents(editable ? figures.discountCents : payment!.discountCents)}</dd></>}
        <dt className="is-strong">{status === 'paid' ? `Paid ${isoLabel(payment!.paidDate!)}` : 'Payment'}</dt><dd className="is-strong">{moneyCents(editable ? figures.amountCents : payment!.amountCents)}</dd><dt>Due</dt><dd>{isoLabel(view.due)}</dd></dl>
      {editable && late && <p className="muted">This date is after the due date.</p>}
      {status === 'scheduled' && payment!.scheduledDate !== today && <p className="muted">It can be marked as paid on {isoLabel(payment!.scheduledDate)}, or move it to today first.</p>}
      {editable && !manager && <p id="pay-role-note" className="muted">Only the AP Manager can schedule, hold or pay. Change “Acting as” in the header to try it.</p>}
      <FieldError id="payment-error" message={errors.form} />
      <div className="dialog-actions dialog-actions--wrap">
        {editable && <ButtonComponent type="submit" isPrimary disabled={!manager} aria-describedby={manager ? undefined : 'pay-role-note'}>{status === 'approved' ? 'Schedule payment' : status === 'on-hold' ? 'Release payment' : 'Move payment'}</ButtonComponent>}
        {status === 'scheduled' && <><ButtonComponent type="button" cssClass="e-outline" disabled={!manager} onClick={() => onStep('hold')}>Hold payment</ButtonComponent>{payment!.scheduledDate === today && <ButtonComponent type="button" cssClass="e-outline" disabled={!manager} onClick={() => onStep('paid')}>Mark as paid</ButtonComponent>}</>}
        <ButtonComponent type="button" cssClass="e-outline" onClick={() => { onClose(); void navigate(`/invoices?invoice=${invoice.id}`); }}>View invoice document</ButtonComponent>
      </div>
    </form>
  );
}
