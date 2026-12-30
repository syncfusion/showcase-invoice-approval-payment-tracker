// The flat rows File Manager reads: a folder per vendor with its invoice PDFs and letters. Shipped PDFs are read-only.
import type { PayablesData } from '../../domain/types.ts';

export type FileRow = { [key: string]: object };
const DENY = { read: true, write: false, writeContents: false, copy: false, download: true, upload: false, message: 'Invoice documents are read-only. Only letters can be renamed or deleted.' }, LETTER = { ...DENY, write: true }, FOLDER = { ...DENY, download: false };
export const letterFile = (name: string): string => `${name}.docx`;
export const letterName = (file: string): string => file.replace(/\.docx$/i, '');

export function fileRows(data: PayablesData): FileRow[] {
  const day = (iso: string) => new Date(`${iso}T00:00:00`), names = new Map(data.vendors.map(v => [v.id, v.name])), today = day(data.demoToday);
  const row = (id: string, name: string, parentId: string | null, filterPath: string, isFile: boolean, hasChild: boolean, date: Date, size: number, type: string, permission: object) => ({ id, name, parentId, filterPath, isFile, hasChild, size, type, dateCreated: date, dateModified: date, permission }) as unknown as FileRow;
  return [row('root', 'Vendors', null, '', false, true, today, 0, '', FOLDER), ...data.vendors.map(v => row(v.id, v.name, 'root', '\\', false, false, today, 0, '', FOLDER)),
    ...data.letters.map(l => row(l.id, letterFile(l.name), l.vendorId, `\\${names.get(l.vendorId)}\\`, true, false, day(l.updatedAt), l.sfdt.length, '.docx', LETTER)),
    ...data.invoices.map(i => row(i.id, `${i.id}.pdf`, i.vendorId, `\\${names.get(i.vendorId)}\\`, true, false, day(i.receivedDate), 3200, '.pdf', DENY))];
}
