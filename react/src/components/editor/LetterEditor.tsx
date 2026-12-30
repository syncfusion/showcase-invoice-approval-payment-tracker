// The Syncfusion Document Editor for one vendor letter, in a chunk of its own. No service URL: anything that needs a server is left out of the toolbar.
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { DocumentEditorContainerComponent, Toolbar, Inject } from '@syncfusion/ej2-react-documenteditor';

export interface LetterEditorHandle { text: () => string; word: () => Promise<Blob> }
const TOOLS = ['Undo', 'Redo', 'Separator', 'Table', 'Hyperlink', 'Header', 'Footer', 'PageSetup', 'PageNumber', 'Break', 'Separator', 'Find'];

export default function LetterEditor({ sfdt, ref, onReady, onChange, onFailed }: { sfdt: string; ref: Ref<LetterEditorHandle>; onReady: () => void; onChange: () => void; onFailed: () => void }) {
  const editor = useRef<DocumentEditorContainerComponent>(null), events = useRef({ onReady, onChange, onFailed }), listening = useRef(false);
  events.current = { onReady, onChange, onFailed };
  const open = () => {
    try { listening.current = false; const doc = editor.current!.documentEditor; doc.enableLocalPaste = true; doc.open(sfdt); doc.fitPage('FitPageWidth'); events.current.onReady(); setTimeout(() => { listening.current = true; }, 300); } catch { events.current.onFailed(); }
  };
  useImperativeHandle(ref, () => ({ text: () => editor.current!.documentEditor.serialize(), word: () => editor.current!.documentEditor.saveAsBlob('Docx') }), []);
  // The editor keeps its size from when it was created, so it follows its box.
  useEffect(() => { const box = document.getElementById('letter-box'), observer = new ResizeObserver(() => editor.current?.resize()); if (box) observer.observe(box); return () => observer.disconnect(); }, []);
  return <DocumentEditorContainerComponent id="letter-editor" ref={editor} height="640px" toolbarItems={TOOLS as never} showPropertiesPane={false} enableTrackChanges={false} enableAutoFocus={false} created={open} contentChange={() => { if (listening.current) events.current.onChange(); }}><Inject services={[Toolbar]} /></DocumentEditorContainerComponent>;
}
