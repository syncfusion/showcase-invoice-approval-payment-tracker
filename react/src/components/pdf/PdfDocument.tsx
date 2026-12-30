// The Syncfusion PDF Viewer, read-only, in a chunk of its own. The engine is served with the app (scripts/copy-pdf-engine.mjs).
import { Inject, Magnification, Navigation, PdfViewerComponent, Print, TextSearch, TextSelection, ThumbnailView, Toolbar } from '@syncfusion/ej2-react-pdfviewer';

const SERVICES = [Toolbar, Magnification, Navigation, ThumbnailView, Print, TextSelection, TextSearch];
const TOOLS = { showTooltip: true, toolbarItems: ['PageNavigationTool', 'MagnificationTool', 'SearchOption', 'PrintOption', 'DownloadOption'] };

export default function PdfDocument({ url, name, onLoaded, onFailed }: { url: string; name: string; onLoaded: () => void; onFailed: () => void }) {
  return (
    <PdfViewerComponent id="invoice-pdf" documentPath={url} resourceUrl={`${location.origin}${import.meta.env.BASE_URL}pdfium`} downloadFileName={name} documentLoad={onLoaded} documentLoadFailed={onFailed} ajaxRequestFailed={onFailed} toolbarSettings={TOOLS as object}
      enableAnnotation={false} enableAnnotationToolbar={false} enableFormDesigner={false} enableFormDesignerToolbar={false} enableFormFields={false} enableStickyNotesAnnotation={false} enableBookmark={false} zoomMode="FitToWidth" height="100%" width="100%">
      <Inject services={SERVICES} />
    </PdfViewerComponent>
  );
}
