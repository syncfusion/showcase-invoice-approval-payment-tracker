import { createContext, use, useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ColumnDirective, ColumnsDirective, GridComponent, Inject, Page, Sort } from '@syncfusion/ej2-react-grids';
import { CircleGauge, Timer, TriangleAlert, Wallet, type LucideIcon } from 'lucide-react';
import { useSession } from '../../app/session.tsx';
import { BarsChart } from '../../components/BarsChart.tsx';
import { FilterBar } from '../../components/FilterBar.tsx';
import { PeriodField, usePeriod } from '../../components/PeriodField.tsx';
import { Panel, StatusBadge } from '../../components/ui.tsx';
import { compactMoney, isoLabel, moneyCents, percent, plural } from '../../domain/format.ts';
import { cycleDays, cycleTone, monthlyVolume, needsAttention, onTimeRate, onTimeTone, paidIn } from '../../domain/metrics.ts';
import { exceptionCounts, invoiceViews, openPayablesCents, type Status, type Tone } from '../../domain/view.ts';
import { TONE_BADGE } from '../../styles/palette.ts';

const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(' ', " '");
function KpiCard({ label, value, note, icon: Icon, tone, to, action }: { label: string; value: string; note: ReactNode; icon: LucideIcon; tone: Tone; to?: string; action?: string }) {
  const body = <><span className={`kpi-card__icon ${TONE_BADGE[tone]}`}><Icon size={18} aria-hidden="true" /></span><span className="kpi-card__label">{label}</span><span className="kpi-card__value">{value}</span><span className="kpi-card__note">{note}</span></>;
  return to ? <Link to={to} className="e-card kpi-card kpi-card--link" aria-label={`${action}: ${value}`}>{body}</Link> : <div className="e-card kpi-card">{body}</div>;
}

interface Row { id: string; vendor: string; amount: number; due: Date; why: string; status: Status }
const Go = createContext<(id: string) => void>(() => {});
function IdCell(row: Row) { const go = use(Go); return <span className="stacked-cell"><button type="button" className="text-link" onClick={() => go(row.id)}>{row.id}</button><small>{row.vendor}</small></span>; }
const idTemplate = (row: Row) => <IdCell {...row} />, statusTemplate = (row: Row) => <StatusBadge status={row.status} />, whyTemplate = (row: Row) => <span>{row.why}</span>;

export default function OverviewPage() {
  const data = useSession().data!, navigate = useNavigate(), state = usePeriod(data), { period } = state, today = isoLabel(data.demoToday);
  const paid = useMemo(() => paidIn(data, period), [data, period]), rate = onTimeRate(paid), days = cycleDays(paid), views = invoiceViews(data), stuck = views.filter(v => v.status === 'exception').length;
  const months = useMemo(() => monthlyVolume(data, period).map(m => ({ month: monthName(m.month), invoiced: m.invoicedCents / 100, paid: m.paidCents / 100, invoicedTip: `${monthName(m.month)}: ${moneyCents(m.invoicedCents)} invoiced`, paidTip: `${monthName(m.month)}: ${moneyCents(m.paidCents)} paid` })), [data, period]);
  const open = useMemo(() => exceptionCounts(data).filter(e => e.count).map(e => ({ ...e, tip: `${e.label}: ${e.count} open` })).reverse(), [data]), attention = useMemo(() => needsAttention(data).map((v): Row => ({ id: v.invoice.id, vendor: v.vendor.name, amount: v.match.payableCents / 100, due: new Date(`${v.due}T00:00:00`), why: v.why, status: v.status })), [data]);
  const query = state.changed ? `&from=${period.from}&to=${period.to}` : '';
  return (
    <div className="page">
      <div className="page-header"><h1>Overview</h1><p>Accounts payable (AP) at a glance: what we owe, what is stuck and whether we pay on time.</p></div>
      <FilterBar title="Show" note="Payment performance and monthly amounts" canReset={state.changed} onReset={() => state.set(null)}><PeriodField state={state} today={data.demoToday} /></FilterBar>
      <div className="kpi-grid">
        <KpiCard label="Open payables" value={compactMoney(openPayablesCents(data) / 100)} icon={Wallet} tone="neutral" note={`As of ${today}`} to="/payments?stage=approved,on-hold,scheduled" action="Review open payables" />
        <KpiCard label="Invoices with open exceptions" value={String(stuck)} icon={TriangleAlert} tone={stuck ? 'warning' : 'success'} note={`As of ${today}`} to="/approvals" action="Review open exceptions" />
        <KpiCard label="On-time payment rate" value={rate === null ? 'No data' : percent(rate)} icon={CircleGauge} tone={rate === null ? 'neutral' : onTimeTone(rate)} note={rate === null ? 'Nothing was paid in this period' : `Of ${plural(paid.length, 'invoice')} paid. Target 95%`} to={`/reports?report=vendors${query}`} action="View payment performance" />
        <KpiCard label="Average cycle time" value={days === null ? 'No data' : `${days.toFixed(1)} days`} icon={Timer} tone={days === null ? 'neutral' : cycleTone(days)} note={days === null ? 'Nothing was paid in this period' : 'From received to paid. Target 10 days'} />
      </div>
      <div className="two-up">
        <Panel title="Invoiced and paid by month" note="Invoices by received month, payments by paid month"><BarsChart id="volume-chart" label="Invoiced and paid amounts by month" rows={months} x="month" axis={compactMoney} height={320} every={months.length > 8 ? 2 : 1} series={[{ field: 'invoiced', tip: 'invoicedTip', name: 'Invoiced', fill: c => c.series[0] }, { field: 'paid', tip: 'paidTip', name: 'Paid', fill: c => c.series[1] }]} /></Panel>
        <Panel title="Open exceptions by type" note="One invoice can have more than one. Select a bar to see its invoices.">{open.length ? <BarsChart id="exception-chart" label="Open exceptions by type" rows={open} x="label" horizontal height={320} series={[{ field: 'count', tip: 'tip', name: 'Open', fill: c => c.series[0] }]} onPoint={i => void navigate(`/approvals?exception=${open[i].type}`)} /> : <div className="app-empty"><h3>No open exceptions</h3><p>Every invoice matches or has been settled.</p></div>}</Panel>
      </div>
      <Panel title="Needs attention" note={`${plural(attention.length, 'invoice')} overdue, on hold, or due within 7 days and not approved`}>
        {attention.length ? <Go value={id => void navigate(`/invoices?invoice=${id}`)}><GridComponent id="attention-grid" dataSource={attention} allowPaging pageSettings={{ pageSize: 12, pageCount: 4 }} allowSorting allowSelection={false} allowTextWrap gridLines="Horizontal">
          <ColumnsDirective>
            <ColumnDirective field="id" headerText="Invoice" isPrimaryKey minWidth="150" template={idTemplate} />
            <ColumnDirective field="why" headerText="Why" minWidth="120" template={whyTemplate} />
            <ColumnDirective field="due" headerText="Due" type="date" format="MMM d, yyyy" width="130" hideAtMedia="(min-width: 900px)" />
            <ColumnDirective field="amount" headerText="Payable" format="C2" width="130" textAlign="Right" hideAtMedia="(min-width: 640px)" />
            <ColumnDirective field="status" headerText="Status" width="170" template={statusTemplate} hideAtMedia="(min-width: 768px)" />
          </ColumnsDirective><Inject services={[Page, Sort]} /></GridComponent></Go> : <div className="app-empty"><h3>Nothing needs attention</h3><p>No open invoice is late or held.</p></div>}
      </Panel>
    </div>
  );
}
