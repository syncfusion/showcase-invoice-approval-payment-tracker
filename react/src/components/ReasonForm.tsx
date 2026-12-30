// A dialog with one required reason, checked by Syncfusion's FormValidator and then by the command itself.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { FormValidator, TextAreaComponent } from '@syncfusion/ej2-react-inputs';
import { REASON_MAX, REASON_MIN, type Result } from '../domain/commands.ts';
import { AppDialog } from './AppDialog.tsx';
import { FieldError } from './forms.tsx';

interface Props { title: string; intro: ReactNode; confirmLabel: string; placeholder: string; danger?: boolean; run: (reason: string) => Result; onClose: () => void; onDone: (result: Result & { ok: true }) => void }
export const ReasonDialog = (props: Props) => <AppDialog title={props.title} onClose={props.onClose}><ReasonForm {...props} /></AppDialog>;

function ReasonForm({ intro, confirmLabel, placeholder, danger, run, onClose, onDone }: Props) {
  const form = useRef<HTMLFormElement>(null), slot = useRef<HTMLDivElement>(null), reason = useRef<TextAreaComponent>(null), validator = useRef<FormValidator | null>(null), [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    const message = `Give a reason of at least ${REASON_MIN} characters.`, enough = (args: { value: string }) => args.value.trim().length >= REASON_MIN;
    const v = new FormValidator(form.current!, { rules: { reason: { required: [true, message], enough: [enough, message], maxLength: [REASON_MAX, `Keep the reason to ${REASON_MAX} characters.`] } }, customPlacement: (_input: HTMLElement, error: HTMLElement) => { slot.current?.replaceChildren(error); } });
    validator.current = v;
    return () => { if (!v.isDestroyed) v.destroy(); };
  }, []);
  function save(event: FormEvent) {
    event.preventDefault();
    const box = document.getElementById('reason-text') as HTMLTextAreaElement;
    if (!validator.current!.validate()) { box.focus(); return; }
    const result = run(box.value);
    if (result.ok) { onDone(result); return; }
    setErrors(result.errors); box.focus();
  }
  return (
    <form ref={form} className="dialog-form" onSubmit={save} noValidate>
      <div className="dialog-text">{intro}</div>
      <div className="form-field"><label htmlFor="reason-text">Reason</label>
        <TextAreaComponent id="reason-text" name="reason" ref={reason} rows={3} width="100%" resizeMode="None" placeholder={placeholder} htmlAttributes={{ 'aria-describedby': 'reason-hint' }} />
        <div ref={slot} role="alert" />
        <p id="reason-hint" className="field-hint">Kept in the invoice history with your role and the time.</p>
        <FieldError id="reason-error" message={errors.reason ?? errors.form} /></div>
      <div className="dialog-actions"><ButtonComponent type="button" onClick={onClose}>Cancel</ButtonComponent><ButtonComponent type="submit" isPrimary={!danger} cssClass={danger ? 'e-danger' : ''}>{confirmLabel}</ButtonComponent></div>
    </form>
  );
}
