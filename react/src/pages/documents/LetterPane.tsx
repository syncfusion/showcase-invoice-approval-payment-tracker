// One vendor letter: a new draft with the figures filled in, or a saved one.
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { TextBoxComponent, type InputEventArgs } from '@syncfusion/ej2-react-inputs';
import { store, useNotify } from '../../app/session.tsx';
import type { LetterEditorHandle } from '../../components/editor/LetterEditor.tsx';
import { LoadingState } from '../../components/LoadingState.tsx';
import { FieldError } from '../../components/forms.tsx';
import { Panel } from '../../components/ui.tsx';
import { isoLabel, moneyCents } from '../../domain/format.ts';
import { draftLetter } from '../../domain/letter.ts';
import type { Letter, PayablesData } from '../../domain/types.ts';
import type { InvoiceView } from '../../domain/view.ts';
import { saveFile } from './DocumentsPage.tsx';
import { letterFile } from './files.ts';

const LetterEditor = lazy(() => import('../../components/editor/LetterEditor.tsx'));
interface Props { data: PayablesData; view: InvoiceView; letter: Letter | null; download: boolean; onDirty: (dirty: boolean) => void; onSaved: (id: string) => void; onInvoice: () => void }

export function LetterPane({ data, view, letter, download, onDirty, onSaved, onInvoice }: Props) {
  // Read once, so saving does not reload the text under the cursor. A new letter is remounted with its id.
  const [start] = useState(() => (letter ? { name: letter.name, sfdt: letter.sfdt } : draftLetter(data, view.invoice))), editor = useRef<LetterEditorHandle>(null), notify = useNotify();
  const [name, setName] = useState(start.name), [changed, setChanged] = useState(!letter), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [attempt, setAttempt] = useState(0), [errors, setErrors] = useState<Record<string, string>>({}), differs = useMemo(() => view.match.totalCents - view.match.payableCents, [view]);
  useEffect(() => { onDirty(changed); return () => onDirty(false); }, [changed]);
  useEffect(() => { if (letter) setName(letter.name); }, [letter?.name]);
  const word = async () => { try { saveFile(await editor.current!.word(), letterFile(name.trim() || start.name)); } catch { notify('The Word file could not be created. Try again.'); } };
  useEffect(() => { if (state === 'ready' && download) void word(); }, [state, download]);
  function save(event: FormEvent) {
    event.preventDefault();
    const result = store.saveLetter({ id: letter?.id ?? null, invoiceId: view.invoice.id, name, sfdt: editor.current!.text() });
    if (!result.ok) { setErrors(result.errors); document.getElementById('letter-name')?.focus(); return; }
    setErrors({}); setChanged(false); notify(`Letter saved in the ${view.vendor.name} folder.`);
    if (!letter) onSaved(result.changes.letters.at(-1)!.id);
  }
  return (
    <Panel title={letter ? 'Vendor letter' : 'New vendor letter'} note={`${view.invoice.id}, ${view.vendor.name}. ${letter ? `Saved ${isoLabel(letter.updatedAt)}` : 'Not saved yet'}${letter && changed ? ', with unsaved changes' : ''}${differs > 0 ? `. Paying ${moneyCents(view.match.payableCents)} of ${moneyCents(view.match.totalCents)}` : ''}`} actions={<ButtonComponent cssClass="e-outline" onClick={onInvoice}>Open invoice record</ButtonComponent>}>
      <form className="letter-bar" onSubmit={save} noValidate>
        <div className="form-field"><label htmlFor="letter-name">Letter name</label><TextBoxComponent id="letter-name" value={name} input={(e: InputEventArgs) => { setName(e.value ?? ''); setChanged(true); setErrors({}); }} /><FieldError id="letter-error" message={errors.name ?? errors.form} /></div>
        <ButtonComponent type="submit" isPrimary disabled={state !== 'ready' || !changed}>Save letter</ButtonComponent>
        <ButtonComponent type="button" cssClass="e-outline" disabled={state !== 'ready'} onClick={() => void word()}>Download as Word</ButtonComponent>
      </form>
      <div className="letter-box" id="letter-box">{state === 'failed' ? <div className="app-empty" role="alert"><h3>The letter did not open</h3><p>Your saved text is safe. Try again.</p><ButtonComponent onClick={() => { setState('loading'); setAttempt(n => n + 1); }}>Try again</ButtonComponent></div> : <>
        <Suspense fallback={null}><LetterEditor key={attempt} ref={editor} sfdt={start.sfdt} onReady={() => setState('ready')} onChange={() => setChanged(true)} onFailed={() => setState('failed')} /></Suspense>
        {state === 'loading' && <LoadingState variant="overlay" label="Loading letter…" />}</>}</div>
    </Panel>
  );
}
