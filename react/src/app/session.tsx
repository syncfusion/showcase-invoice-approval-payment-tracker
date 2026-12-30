// Composition: which repository, storage and clock this build uses, and the hooks pages read them with.
import { createContext, use, useCallback, useMemo, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { JsonInvoiceRepository, WebStoragePersistence, demoClock } from '../adapters/browserAdapters.ts';
import { invoicePdf } from '../adapters/invoicePdf.ts';
import { PayablesStore, type SessionState } from '../application/store.ts';
import { EXCEPTION_NAMES } from '../domain/matching.ts';
import type { ExceptionType, PayablesData } from '../domain/types.ts';
import { STATUSES, type InvoiceFilters, type Status } from '../domain/view.ts';

const customer = import.meta.env.VITE_APP_PROFILE === 'customer';
export const store = new PayablesStore(new JsonInvoiceRepository(`${import.meta.env.BASE_URL}data/payables.json`), new WebStoragePersistence(() => (customer ? localStorage : sessionStorage)), demoClock);
export const KEPT_WHERE = customer ? 'Your changes stay in this browser.' : 'Your changes stay in this tab.';
/** An invoice's paper, made from the shipped record in the week on screen. A visitor's edits never change it. */
export const invoiceFile = (id: string): Blob => new Blob([invoicePdf(store.getState().baseline!, id)], { type: 'application/pdf' });
export const useSession = (): SessionState => useSyncExternalStore(store.subscribe, store.getState);

export const NotifyContext = createContext<(message: string) => void>(() => {});
export const useNotify = () => use(NotifyContext);

export interface Scope { filters: InvoiceFilters; selectedId: string | null; change: (next: Partial<InvoiceFilters> & { selectedId?: string | null }, replace?: boolean) => void }
/** Filters and the open invoice live in the address, so a view can be shared and survives a reload. */
export function useScope(data: PayablesData): Scope {
  const [params, setParams] = useSearchParams();
  const scope = useMemo(() => {
    const vendor = params.get('vendor'), exception = params.get('exception') as ExceptionType | null, id = params.get('invoice');
    return { selectedId: data.invoices.some(i => i.id === id) ? id : null, filters: { vendor: data.vendors.some(v => v.id === vendor) ? vendor : null, exception: exception && exception in EXCEPTION_NAMES ? exception : null,
      statuses: (params.get('stage')?.split(',') ?? []).filter((s): s is Status => STATUSES.some(x => x.id === s)), search: params.get('q') ?? '' } };
  }, [data, params]);
  const change = useCallback<Scope['change']>((next, replace = false) => setParams(old => {
    const p = new URLSearchParams(old), put = (key: string, value: string | null | undefined) => (value ? p.set(key, value) : p.delete(key));
    if (next.vendor !== undefined) put('vendor', next.vendor);
    if (next.statuses !== undefined) put('stage', next.statuses.join(','));
    if (next.exception !== undefined) put('exception', next.exception);
    if (next.search !== undefined) put('q', next.search);
    if (next.selectedId !== undefined) put('invoice', next.selectedId);
    return p;
  }, { replace }), [setParams]);
  return { ...scope, change };
}
