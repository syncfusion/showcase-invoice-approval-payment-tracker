// Loading, ready and failed states around the PDF Viewer. The viewer is taken down on failure, so its own error box never covers the message.
import { Suspense, lazy, useEffect, useState } from 'react';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { invoiceFile, useSession } from '../../app/session.tsx';
import { LoadingState } from '../LoadingState.tsx';

const PdfDocument = lazy(() => import('./PdfDocument.tsx'));
export function DocumentPane({ invoiceId }: { invoiceId: string }) {
  const { baseline } = useSession(), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [source, setSource] = useState<string | null>(null), [attempt, setAttempt] = useState(0);
  // The paper is made here, again whenever the demo's week changes. Without a server the viewer takes a blob address.
  useEffect(() => {
    const stop = new AbortController();
    let object = '';
    setState('loading'); setSource(null);
    // The viewer reports nothing when its own engine cannot load, so that is checked first.
    void (async () => {
      try {
        const engine = await fetch(`${import.meta.env.BASE_URL}pdfium/pdfium.wasm`, { signal: stop.signal });
        if (!engine.ok) throw new Error(`HTTP ${engine.status}`);
        await engine.arrayBuffer();
        if (stop.signal.aborted) return;
        object = URL.createObjectURL(invoiceFile(invoiceId));
        setSource(object);
      } catch { if (!stop.signal.aborted) setState('failed'); }
    })();
    return () => { stop.abort(); if (object) URL.revokeObjectURL(object); };
  }, [invoiceId, baseline, attempt]);
  return (
    <div className="document-box">
      {state === 'failed' ? <div className="app-empty" role="alert"><h3>The invoice document did not load</h3><p>The match panel has the same lines and totals. Check your connection, then try again.</p><ButtonComponent onClick={() => setAttempt(n => n + 1)}>Try again</ButtonComponent></div> : <>
        <Suspense fallback={null}>{source && <PdfDocument key={source} url={source} name={invoiceId} onLoaded={() => setState('ready')} onFailed={() => setState('failed')} />}</Suspense>
        {state === 'loading' && <LoadingState variant="overlay" label="Loading invoice document…" />}
      </>}
    </div>
  );
}
