// Copies the PDF Viewer's engine from the installed package into public/pdfium, so it always matches the package version and no CDN is needed.
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = path => fileURLToPath(new URL(path, import.meta.url));
cpSync(at('../node_modules/@syncfusion/ej2-pdfviewer/dist/ej2-pdfviewer-lib'), at('../public/pdfium'), { recursive: true });
