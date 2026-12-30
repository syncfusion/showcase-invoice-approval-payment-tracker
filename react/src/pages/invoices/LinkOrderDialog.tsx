import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { DropDownListComponent } from '@syncfusion/ej2-react-dropdowns';
import { FormValidator } from '@syncfusion/ej2-react-inputs';
import { store } from '../../app/session.tsx';
import { AppDialog } from '../../components/AppDialog.tsx';
import { FieldError } from '../../components/forms.tsx';
import type { Result } from '../../domain/commands.ts';
import { isoLabel } from '../../domain/format.ts';
import type { Invoice, PayablesData } from '../../domain/types.ts';

interface Props { data: PayablesData; invoice: Invoice; onClose: () => void; onDone: (result: Result & { ok: true }) => void }
export const LinkOrderDialog = (props: Props) => <AppDialog title="Link purchase order" onClose={props.onClose}><LinkOrderForm {...props} /></AppDialog>;

function LinkOrderForm({ data, invoice, onClose, onDone }: Props) {
  const form = useRef<HTMLFormElement>(null), slot = useRef<HTMLDivElement>(null), choice = useRef<DropDownListComponent>(null), validator = useRef<FormValidator | null>(null), [errors, setErrors] = useState<Record<string, string>>({});
  // Orders another live invoice already bills are left out; the newest comes first.
  const billed = new Set(data.invoices.filter(i => i.stage !== 'rejected').map(i => i.purchaseOrderId));
  const options = data.purchaseOrders.filter(o => o.vendorId === invoice.vendorId && !billed.has(o.id)).sort((a, b) => b.orderDate.localeCompare(a.orderDate)).map(o => ({ id: o.id, name: `${o.id}, ${isoLabel(o.orderDate)}: ${o.lines.map(l => `${l.quantity} ${l.description}`).join('; ')}` }));
  useEffect(() => {
    const v = new FormValidator(form.current!, { rules: { order: { required: [true, 'Choose a purchase order.'] } }, customPlacement: (_input: HTMLElement, error: HTMLElement) => { slot.current?.replaceChildren(error); } });
    validator.current = v;
    return () => { if (!v.isDestroyed) v.destroy(); };
  }, []);
  function save(event: FormEvent) {
    event.preventDefault();
    if (!validator.current!.validate()) { choice.current?.focusIn(); return; }
    const result = store.linkPurchaseOrder({ invoiceId: invoice.id, purchaseOrderId: String(choice.current?.value ?? '') });
    if (result.ok) onDone(result); else { setErrors(result.errors); choice.current?.focusIn(); }
  }
  return (
    <form ref={form} className="dialog-form" onSubmit={save} noValidate>
      <p className="dialog-text">Billed on this invoice: {invoice.lines.map(l => `${l.quantity} ${l.description}`).join('; ')}.</p>
      <div className="form-field"><label htmlFor="link-order">Purchase order</label>
        <DropDownListComponent id="link-order" name="order" ref={choice} dataSource={options} fields={{ text: 'name', value: 'id' }} placeholder="Choose an open order" htmlAttributes={{ name: 'order', 'aria-label': 'Purchase order' }} />
        <div ref={slot} role="alert" /><FieldError id="link-order-error" message={errors.purchaseOrderId ?? errors.form} />
        {!options.length && <p className="field-hint">This vendor has no open order.</p>}</div>
      <div className="dialog-actions"><ButtonComponent type="button" onClick={onClose}>Cancel</ButtonComponent><ButtonComponent type="submit" isPrimary>Link order</ButtonComponent></div>
    </form>
  );
}
