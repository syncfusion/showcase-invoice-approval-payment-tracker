// The one session model. Pages read `data`; edits go through commands.
import { confirmMatch, linkPurchaseOrder, markNotDuplicate, overrideException, payMatchedAmount, type Actor, type Result } from '../domain/commands.ts';
import { approve, deleteLetter, holdPayment, markPaid, reject, releasePayment, renameLetter, reschedulePayment, saveLetter, schedulePayment, sendBack, undoApproval } from '../domain/decisions.ts';
import { isoLabel } from '../domain/format.ts';
import { rollData, weeksSince } from '../domain/roll.ts';
import { NO_CHANGES, type Changes, type PayablesData, type Payment, type Person, type Role } from '../domain/types.ts';
import { validateData } from '../domain/validate.ts';
import { applyChanges } from '../domain/view.ts';
import type { Clock, InvoiceRepository, SessionPersistence } from './ports.ts';

export interface SessionState { status: 'loading' | 'ready' | 'error'; error: string | null; notice: string | null; baseline: PayablesData | null; data: PayablesData | null; changes: Changes; role: Role; revision: number }
const START: SessionState = { status: 'loading', error: null, notice: null, baseline: null, data: null, changes: NO_CHANGES, role: 'finance-operations', revision: 0 };
const NOT_KEPT = 'This browser is not saving changes. They will be lost when you close or reload the page.';
type Command<I> = (baseline: PayablesData, changes: Changes, actor: Actor, input: I) => Result;
type Reasoned = { invoiceId: string; reason: string };

export class PayablesStore {
  private state: SessionState = START;
  private listeners = new Set<() => void>();
  private repository: InvoiceRepository;
  private persistence: SessionPersistence;
  private clock: Clock;
  constructor(repository: InvoiceRepository, persistence: SessionPersistence, clock: Clock) { this.repository = repository; this.persistence = persistence; this.clock = clock; }

  private source: PayablesData | null = null;
  /** How far the demo has moved. Fixed while the app is open, so nothing shifts under someone working. */
  private weeks = 0;
  private currentWeeks = (): number => weeksSince(this.source!.demoToday, this.clock.date());

  getState = (): SessionState => this.state;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(next: Partial<SessionState>) { this.state = { ...this.state, ...next }; this.listeners.forEach(listener => listener()); }

  async load(): Promise<void> {
    this.set({ status: 'loading', error: null });
    try {
      const value = await this.repository.load(), shipped = validateData(value);
      if (shipped) { this.set({ status: 'error', error: shipped }); return; }
      this.source = value as PayablesData;
      const current = this.currentWeeks(), { overlay, notice } = this.persistence.load(this.source.datasetVersion);
      // Saved edits stay in the week they were made, so they and the dates around them still agree.
      this.weeks = overlay && Object.values(overlay.changes).some(list => list.length) ? overlay.weeks : current;
      let baseline = rollData(this.source, this.weeks), changes = overlay?.changes ?? NO_CHANGES, data = applyChanges(baseline, changes), message = notice;
      if (overlay && validateData(data, true)) { this.weeks = current; changes = NO_CHANGES; data = baseline = rollData(this.source, current); message = 'Your saved changes could not be read, so the demo data was restored.'; this.persistence.clear(); }
      const problem = validateData(baseline);
      if (problem) { this.set({ status: 'error', error: problem }); return; }
      if (this.weeks < current) message = `Your saved changes keep the demo on ${isoLabel(baseline.demoToday)}. Reset to demo data to move to the current week.`;
      this.set({ status: 'ready', baseline, data, changes, role: overlay?.actingRole ?? 'finance-operations', notice: message, revision: this.state.revision + 1 });
    } catch { this.set({ status: 'error', error: 'The invoice data could not be loaded.' }); }
  }

  /** The first person with the acting role stands in for the visitor. */
  person = (): Person => this.state.baseline!.people.find(p => p.role === this.state.role)!;
  private run<I>(command: Command<I>, input: I): Result {
    const baseline = this.state.baseline!, result = command(baseline, this.state.changes, { person: this.person(), at: this.clock.now(baseline.demoToday) }, input);
    if (result.ok) this.commit(result.changes, this.state.role);
    return result;
  }
  private commit(changes: Changes, role: Role) {
    const baseline = this.state.baseline!, kept = this.persistence.save({ overlayVersion: 3, datasetVersion: baseline.datasetVersion, weeks: this.weeks, changes, actingRole: role, savedAt: new Date().toISOString() });
    this.set({ changes, role, data: applyChanges(baseline, changes), revision: this.state.revision + 1, notice: kept ? this.state.notice : NOT_KEPT });
  }

  confirmMatch = (id: string): Result => this.run(confirmMatch, id);
  linkPurchaseOrder = (input: { invoiceId: string; purchaseOrderId: string }): Result => this.run(linkPurchaseOrder, input);
  payMatchedAmount = (input: { invoiceId: string; reason: string }): Result => this.run(payMatchedAmount, input);
  overrideException = (input: { invoiceId: string; exceptionId: string; reason: string }): Result => this.run(overrideException, input);
  markNotDuplicate = (input: { invoiceId: string; exceptionId: string; reason: string }): Result => this.run(markNotDuplicate, input);
  approve = (id: string): Result => this.run(approve, id);
  sendBack = (input: Reasoned): Result => this.run(sendBack, input);
  reject = (input: Reasoned): Result => this.run(reject, input);
  undoApproval = (id: string): Result => this.run(undoApproval, id);
  schedulePayment = (input: { invoiceId: string; date: string | null; method: Payment['method'] }): Result => this.run(schedulePayment, input);
  reschedulePayment = (input: { invoiceId: string; date: string | null }): Result => this.run(reschedulePayment, input);
  holdPayment = (input: Reasoned): Result => this.run(holdPayment, input);
  releasePayment = (input: { invoiceId: string; date: string | null }): Result => this.run(releasePayment, input);
  markPaid = (id: string): Result => this.run(markPaid, id);
  saveLetter = (input: { id: string | null; invoiceId: string; name: string; sfdt: string }): Result => this.run(saveLetter, input);
  renameLetter = (input: { id: string; name: string }): Result => this.run(renameLetter, input);
  deleteLetter = (id: string): Result => this.run(deleteLetter, id);
  setRole = (role: Role): void => this.commit(this.state.changes, role);
  dismissNotice = (): void => this.set({ notice: null });
  /** Clears the edits and moves to the current week. */
  resetDemo = (): void => {
    this.persistence.clear(); this.weeks = this.currentWeeks();
    const baseline = rollData(this.source!, this.weeks);
    this.set({ changes: NO_CHANGES, role: 'finance-operations', baseline, data: baseline, notice: null, revision: this.state.revision + 1 });
  };
}
