import { useEffect, useState } from 'react';
import { invoiceFile, useSession } from '../app/session.tsx';

/** Operations status, outside the app shell. Checks what this app depends on in the browser. */
export default function HealthzPage() {
  const { status, error, data } = useSession();
  const [engine, setEngine] = useState('Checking');
  useEffect(() => { void fetch(`${import.meta.env.BASE_URL}pdfium/pdfium.wasm`, { method: 'HEAD' }).then(r => setEngine(r.ok && !r.headers.get('content-type')?.includes('html') ? 'Available' : 'Unavailable'), () => setEngine('Unavailable')); }, []);
  const [pdf, setPdf] = useState('Checking');
  useEffect(() => { if (status === 'ready') void invoiceFile('INV-1287').slice(0, 5).text().then(start => setPdf(start === '%PDF-' ? 'Available' : 'Unavailable')); else if (status === 'error') setPdf('Unavailable'); }, [status]);
  let storage = 'Available';
  try { sessionStorage.setItem('healthz', '1'); sessionStorage.removeItem('healthz'); } catch { storage = 'Blocked: edits stay in memory'; }
  const state = status === 'loading' || pdf === 'Checking' || engine === 'Checking' ? 'Checking' : status === 'ready' && pdf === 'Available' && engine === 'Available' ? 'Healthy' : 'Unhealthy';
  return (
    <main className="healthz"><h1>Invoice Approval and Payment Tracker: {state}</h1>
      <dl><dt>Version</dt><dd>{__APP_VERSION__}</dd><dt>Invoice data</dt><dd>{status === 'ready' ? `Valid, dataset ${data!.datasetVersion}, schema ${data!.schemaVersion}, today ${data!.demoToday}` : error ?? 'Loading'}</dd><dt>Sample document</dt><dd>{pdf}</dd><dt>Document engine</dt><dd>{engine}</dd><dt>Browser storage</dt><dd>{storage}</dd><dt>Checked</dt><dd>{new Date().toISOString()}</dd></dl>
    </main>
  );
}
