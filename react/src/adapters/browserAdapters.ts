// Browser implementations: the shipped JSON file, the demo clock, and web storage for a visitor's edits.
import type { Clock, InvoiceRepository, LoadedOverlay, Overlay, SessionPersistence } from '../application/ports.ts';

export const SESSION_KEY = 'invoice-approval-payment-tracker_session_v2';
/** Edits saved before document numbers lost their year. They no longer fit the data. */
const OLD_KEY = 'invoice-approval-payment-tracker_session_v1';
const CLEARED = 'The demo data was updated, so your earlier changes were cleared.';

export class JsonInvoiceRepository implements InvoiceRepository {
  private url: string;
  constructor(url: string) { this.url = url; }
  async load(): Promise<unknown> {
    const response = await fetch(this.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
}
const pad = (n: number): string => String(n).padStart(2, '0');
/** The visitor's own date, and the demo's date with the visitor's time of day. */
export const demoClock: Clock = { date: () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, now: demoToday => `${demoToday}T${new Date().toISOString().slice(11, 19)}Z` };

const isOverlay = (v: Overlay): boolean => v?.overlayVersion === 3 && typeof v.datasetVersion === 'string' && Number.isInteger(v.weeks) && v.weeks >= 0 && (['invoices', 'payments', 'letters', 'deletedLetters', 'auditEntries'] as const).every(key => Array.isArray(v.changes?.[key])) && ['finance-operations', 'ap-manager'].includes(v.actingRole);

/** Public profile: sessionStorage, private to the tab. Customer profile: localStorage, this browser only. */
export class WebStoragePersistence implements SessionPersistence {
  private storage: () => Storage;
  constructor(storage: () => Storage) { this.storage = storage; }
  load(datasetVersion: string): LoadedOverlay {
    try {
      const text = this.storage().getItem(SESSION_KEY);
      if (!text) {
        const old = this.storage().getItem(OLD_KEY) !== null;
        if (old) this.storage().removeItem(OLD_KEY);
        return { overlay: null, notice: old ? CLEARED : null };
      }
      let overlay: Overlay | null = null;
      try { overlay = JSON.parse(text) as Overlay; } catch { /* handled below */ }
      if (overlay && isOverlay(overlay) && overlay.datasetVersion === datasetVersion) return { overlay, notice: null };
      this.clear();
      return { overlay: null, notice: CLEARED };
    } catch { return { overlay: null, notice: null }; }
  }
  save(overlay: Overlay): boolean { try { this.storage().setItem(SESSION_KEY, JSON.stringify(overlay)); return true; } catch { return false; } }
  clear(): void { try { this.storage().removeItem(SESSION_KEY); } catch { /* nothing was stored */ } }
}
