// Small shared pieces. A status is always an icon and a word as well as a colour.
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CalendarCheck, CircleCheck, CirclePause, Hourglass, OctagonX, ScanSearch, TriangleAlert, type LucideIcon } from 'lucide-react';
import { statusInfo, type Status, type Tone } from '../domain/view.ts';
import { TONE_BADGE } from '../styles/palette.ts';

const ICONS: Record<Status, LucideIcon> = { 'to-match': ScanSearch, exception: TriangleAlert, 'awaiting-approval': Hourglass, approved: CircleCheck, scheduled: CalendarCheck, 'on-hold': CirclePause, paid: CircleCheck, rejected: OctagonX };

export function ToneBadge({ tone, icon: Icon, children }: { tone: Tone; icon: LucideIcon; children: ReactNode }) {
  return <span className={`status-badge ${TONE_BADGE[tone]}`}><Icon size={13} aria-hidden="true" />{children}</span>;
}
export const StatusBadge = ({ status }: { status: Status }) => <ToneBadge tone={statusInfo(status).tone} icon={ICONS[status]}>{statusInfo(status).label}</ToneBadge>;

export function Panel({ title, note, actions, children, className = '' }: { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`e-card app-panel ${className}`} aria-label={title}>
      <div className="e-card-header app-panel__header"><div className="app-panel__heading"><h2 className="app-panel__title">{title}</h2>{note && <div className="app-panel__note">{note}</div>}</div>{actions && <div className="app-panel__actions">{actions}</div>}</div>
      <div className="e-card-content app-panel__content">{children}</div>
    </section>
  );
}

/** The element's width, known before the first paint, so a chart never mounts at the wrong size. */
export function useMeasuredWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    // A chart given a stream of widths, as while the sidebar slides, can ignore the last one. It gets one, once the width is still.
    let timer = 0;
    const observer = new ResizeObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(measure, 120); });
    observer.observe(element);
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, []);
  return [ref, width];
}
