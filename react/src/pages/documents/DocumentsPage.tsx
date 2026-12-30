import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { DetailsView, FileManagerComponent, Inject, NavigationPane, Toolbar, type BeforeDownloadEventArgs, type DeleteEventArgs, type FileOpenEventArgs, type RenameEventArgs } from '@syncfusion/ej2-react-filemanager';
import { FileSearch } from 'lucide-react';
import { invoiceFile, store, useNotify, useSession } from '../../app/session.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { DocumentPane } from '../../components/pdf/DocumentPane.tsx';
import { Panel } from '../../components/ui.tsx';
import { isoLabel, moneyCents } from '../../domain/format.ts';
import { invoiceViews } from '../../domain/view.ts';
import { fileRows, letterName } from './files.ts';
import { LetterPane } from './LetterPane.tsx';

const SERVICES = [DetailsView, NavigationPane, Toolbar];
const COLUMNS = [{ field: 'name', headerText: 'Name', minWidth: 140, template: '<span class="e-fe-text">${name}</span>' }, { field: '_fm_modified', headerText: 'Date', type: 'dateTime', format: 'MMM d, yyyy', width: '110' }];
interface Item { id: string; name: string; isFile: boolean }
export function saveFile(blob: Blob | string, name: string) { const link = document.createElement('a'), url = typeof blob === 'string' ? blob : URL.createObjectURL(blob); link.href = url; link.download = name; link.click(); if (typeof blob !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); }

export default function DocumentsPage() {
  const data = useSession().data!, notify = useNotify(), navigate = useNavigate(), [params, setParams] = useSearchParams(), dirty = useRef(false), pane = useRef<HTMLDivElement>(null), [next, setNext] = useState<{ file: string; download: boolean } | null>(null), [download, setDownload] = useState(false);
  const file = params.get('file'), letterFor = params.get('letterFor'), letter = data.letters.find(l => l.id === file), view = invoiceViews(data).find(v => v.invoice.id === (letter?.invoiceId ?? file ?? letterFor)), drafting = !letter && !!letterFor && !file && !!view;
  const items = useMemo(() => fileRows(data), [data.vendors, data.invoices, data.letters]);
  const go = useCallback((id: string | null, save = false) => { dirty.current = false; setDownload(save); setParams(id ? { file: id } : {}); if (id) setTimeout(() => pane.current?.focus({ preventScroll: matchMedia('(min-width: 1200px)').matches }), 50); }, [setParams]);
  const show = (id: string, save = false) => { if (dirty.current && id !== file) setNext({ file: id, download: save }); else go(id, save); };
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); }; addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn); }, []);

  // Local data has no server, so the page opens and downloads files itself, and the store renames and deletes letters.
  const openFile = (e: FileOpenEventArgs) => { const item = e.fileDetails as unknown as Item; if (item?.isFile) { e.cancel = true; show(item.id); } };
  const downloadFile = (e: BeforeDownloadEventArgs) => { e.cancel = true; for (const item of ((e.data as { data?: Item[] })?.data ?? [])) { if (item.name.endsWith('.pdf')) saveFile(invoiceFile(item.id), item.name); else show(item.id, true); } };
  const rename = (e: RenameEventArgs) => { e.cancel = true; const item = e.itemData![0] as unknown as Item, result = store.renameLetter({ id: item.id, name: letterName(e.newName ?? '') }); notify(result.ok ? 'Letter renamed.' : Object.values(result.errors)[0]); closeDialog(); };
  const remove = (e: DeleteEventArgs) => { e.cancel = true; const item = e.itemData![0] as unknown as Item, result = store.deleteLetter(item.id); if (result.ok && file === item.id) go(null); notify(result.ok ? 'Letter deleted.' : Object.values(result.errors)[0]); closeDialog(); };
  const manager = useRef<FileManagerComponent>(null), closeDialog = () => setTimeout(() => (manager.current as unknown as { dialogObj?: { hide: () => void } } | null)?.dialogObj?.hide(), 0);
  // Opens in the folder of the file that is shown.
  const [startPath] = useState(() => (view ? `/${view.vendor.id}/` : '/'));

  return (
    <div className="page">
      <div className="page-header"><h1>Documents</h1><p>Invoice files and letters, in a folder for each vendor.</p></div>
      <div className="two-up two-up--files">
        <Panel title="Files" note="Open a file to read it here" actions={<ButtonComponent cssClass="e-outline e-small" onClick={() => { if (manager.current) manager.current.path = '/'; }}>All vendors</ButtonComponent>}>
          <FileManagerComponent id="invoice-files" ref={manager} fileSystemData={items} path={startPath} view="Details" height="640px" allowMultiSelection={false} allowDragAndDrop={false} detailsViewSettings={{ columns: COLUMNS }} navigationPaneSettings={{ visible: false }}
            toolbarSettings={{ items: ['Download', 'Rename', 'Delete', 'Details'] }} contextMenuSettings={{ file: ['Open', '|', 'Download', 'Rename', 'Delete', '|', 'Details'], folder: ['Open', '|', 'Details'], layout: ['SortBy'], visible: true }}
            fileOpen={openFile} beforeDownload={downloadFile} beforeRename={rename} beforeDelete={remove}><Inject services={SERVICES} /></FileManagerComponent>
        </Panel>
        <div className="open-file" ref={pane} tabIndex={-1} role="region" aria-label="Open file">{view && (letter || drafting) ? <LetterPane key={letter?.id ?? `new-${view.invoice.id}`} data={data} view={view} letter={letter ?? null} download={download} onDirty={value => { dirty.current = value; }} onSaved={id => go(id)} onInvoice={() => void navigate(`/invoices?invoice=${view.invoice.id}`)} />
          : view && file ? <Panel title={`${view.invoice.id}, ${view.vendor.name}`} note={`${moneyCents(view.match.totalCents)}, dated ${isoLabel(view.invoice.invoiceDate)}`} actions={<><ButtonComponent cssClass="e-outline" onClick={() => setParams({ letterFor: view.invoice.id })}>Create vendor letter</ButtonComponent><ButtonComponent cssClass="e-outline" onClick={() => void navigate(`/invoices?invoice=${view.invoice.id}`)}>Open invoice record</ButtonComponent></>}><DocumentPane invoiceId={view.invoice.id} /></Panel>
            : <Panel title="Nothing open"><div className="app-empty"><FileSearch size={28} aria-hidden="true" /><h3>Choose a file to read</h3><p>Open a vendor folder, then an invoice or a letter. To write a letter, open the invoice first.</p><ButtonComponent onClick={() => show(data.letters[0]?.id ?? 'INV-1287')}>Open an example</ButtonComponent></div></Panel>}</div>
      </div>
      <ConfirmDialog open={!!next} title="Leave without saving?" confirmLabel="Discard changes" onCancel={() => setNext(null)} onConfirm={() => { const n = next!; setNext(null); go(n.file, n.download); }}>Your changes to this letter have not been saved.</ConfirmDialog>
    </div>
  );
}
