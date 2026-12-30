// A modal Syncfusion Dialog, mounted while open. Escape and the close button close it; focus returns to the opener.
// The Dialog moves itself to <body>. The portal makes React listen there too (or a submit would reload the page),
// and the host <div> gives React a node of its own to remove.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DialogComponent } from '@syncfusion/ej2-react-popups';

export function AppDialog({ title, width = 480, onClose, children }: { title: string; width?: number; onClose: () => void; children: ReactNode }) {
  const [opener] = useState(() => document.activeElement as HTMLElement | null), latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => () => { window.setTimeout(() => { if (opener?.isConnected) opener.focus(); }, 0); }, [opener]);
  // The Dialog hears Escape only while focus is inside it, and it focuses nothing when its first field is disabled.
  // So take focus when nothing in it has it, and listen on the document for Escape from anywhere else.
  const dialog = useRef<DialogComponent>(null);
  useEffect(() => {
    let ready = false, early = false;
    const inside = () => !!document.activeElement?.closest('.app-dialog, .e-popup');
    // Closing it while it is still opening would leave it and its overlay behind, so an early Escape waits, wherever focus is.
    const timer = window.setTimeout(() => { ready = true; if (early) latest.current(); else if (!inside()) dialog.current?.element.focus(); }, 80);
    const listen = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (!ready) { early = true; e.stopPropagation(); } else if (!inside()) latest.current(); };
    document.addEventListener('keydown', listen, true);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', listen, true); };
  }, []);
  return createPortal(<div>
    <DialogComponent ref={dialog} header={title} width={`min(${width}px, calc(100vw - 32px))`} isModal showCloseIcon closeOnEscape target={document.body} animationSettings={{ effect: 'None' }} cssClass="app-dialog" close={() => latest.current()}>
      <div>{children}</div>
    </DialogComponent>
  </div>, document.body);
}
