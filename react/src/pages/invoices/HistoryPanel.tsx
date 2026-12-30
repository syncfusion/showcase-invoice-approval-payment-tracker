import { Panel } from '../../components/ui.tsx';
import { ROLE_NAMES } from '../../domain/commands.ts';
import { plural, stampLabel } from '../../domain/format.ts';
import { ACTION_NAMES, readable } from '../../domain/audit.ts';
import type { PayablesData } from '../../domain/types.ts';

export function HistoryPanel({ data, invoiceId }: { data: PayablesData; invoiceId: string }) {
  const entries = data.auditEntries.filter(a => a.invoiceId === invoiceId).reverse(), people = new Map(data.people.map(p => [p.id, p]));
  return (
    <Panel title="History" note={`${plural(entries.length, 'entry', 'entries')}, newest first. Entries cannot be changed.`} className="history-panel">
      <ol className="history">{entries.map(a => <li key={a.id}><p><strong>{ACTION_NAMES[a.action]}</strong></p><p>{readable(a.detail)}</p>{a.reason && <blockquote>“{a.reason}”</blockquote>}<p className="muted">{people.get(a.personId)!.name}, {ROLE_NAMES[people.get(a.personId)!.role]}. {stampLabel(a.at)}</p></li>)}</ol>
    </Panel>
  );
}
