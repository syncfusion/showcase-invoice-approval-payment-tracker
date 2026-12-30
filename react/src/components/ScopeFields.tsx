// Vendor and exception filters, shared by Invoices, Approval Queue and Payments.
import { useMemo } from 'react';
import { DropDownListComponent, type ChangeEventArgs } from '@syncfusion/ej2-react-dropdowns';
import { EXCEPTION_NAMES } from '../domain/matching.ts';
import type { ExceptionType, Vendor } from '../domain/types.ts';
import { FilterField } from './FilterBar.tsx';

const FIELDS = { text: 'name', value: 'id' }, TYPES = [{ id: 'all', name: 'All types' }, ...(Object.keys(EXCEPTION_NAMES) as ExceptionType[]).map(id => ({ id, name: EXCEPTION_NAMES[id] }))];
export function VendorField({ vendors, value, onChange }: { vendors: Vendor[]; value: string | null; onChange: (id: string | null) => void }) {
  const options = useMemo(() => [{ id: 'all', name: 'All vendors' }, ...vendors.map(v => ({ id: v.id, name: v.name })).sort((a, b) => a.name.localeCompare(b.name))], [vendors]);
  return <FilterField label="Vendor" htmlFor="vendor-filter"><DropDownListComponent id="vendor-filter" dataSource={options} fields={FIELDS} value={value ?? 'all'} allowFiltering filterType="Contains" htmlAttributes={{ 'aria-label': 'Vendor' }} change={(e: ChangeEventArgs) => { if (e.isInteracted) onChange(e.value === 'all' ? null : String(e.value)); }} /></FilterField>;
}
export function ExceptionField({ value, onChange }: { value: ExceptionType | null; onChange: (type: ExceptionType | null) => void }) {
  return <FilterField label="Exception type" htmlFor="exception-filter"><DropDownListComponent id="exception-filter" dataSource={TYPES} fields={FIELDS} value={value ?? 'all'} htmlAttributes={{ 'aria-label': 'Exception type' }} change={(e: ChangeEventArgs) => { if (e.isInteracted) onChange(e.value === 'all' ? null : (e.value as ExceptionType)); }} /></FilterField>;
}
