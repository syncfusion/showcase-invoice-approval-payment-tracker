// What the application needs from outside. Adapters implement these; a customer can replace any of them.
import type { Changes, Role } from '../domain/types.ts';

export interface InvoiceRepository { load(): Promise<unknown> }
export interface Clock {
  /** The visitor's calendar date, YYYY-MM-DD. */
  date(): string;
  /** The current moment on the demo's today, as ISO UTC. */ now(demoToday: string): string;
}
/** `weeks` is how far the demo had moved when the changes were made. */
export interface Overlay { overlayVersion: 3; datasetVersion: string; weeks: number; changes: Changes; actingRole: Role; savedAt: string }
export type LoadedOverlay = { overlay: Overlay | null; notice: string | null };
export interface SessionPersistence {
  load(datasetVersion: string): LoadedOverlay;
  /** False when the browser refused; the app then keeps working in memory. */
  save(overlay: Overlay): boolean;
  clear(): void;
}
