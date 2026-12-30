import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';
import { DropDownListComponent, type ChangeEventArgs } from '@syncfusion/ej2-react-dropdowns';
import { Aggregate, AggregateColumnDirective, AggregateColumnsDirective, AggregateDirective, AggregatesDirective, ExcelExport, GridComponent, Inject, Page, PdfExport, Sort, type ExcelExportProperties, type PdfExportProperties } from '@syncfusion/ej2-react-grids';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { useNotify, useSession } from '../../app/session.tsx';
import { BarsChart } from '../../components/BarsChart.tsx';
import { FilterBar, FilterField } from '../../components/FilterBar.tsx';
import { PeriodField, periodLabel, usePeriod } from '../../components/PeriodField.tsx';
import { Panel } from '../../components/ui.tsx';
import { plural } from '../../domain/format.ts';
import { REPORTS, buildReport, reportFile, reportScope, type ReportId } from './reports.ts';

const SERVICES = [Page, Sort, Aggregate, ExcelExport, PdfExport];
export default function ReportsPage() {
  const data = useSession().data!, notify = useNotify(), state = usePeriod(data), { period } = state, [params, setParams] = useSearchParams(), grid = useRef<GridComponent>(null), [busy, setBusy] = useState(false);
  const chosen = REPORTS.find(r => r.id === params.get('report')) ?? REPORTS[0], id = chosen.id, report = useMemo(() => buildReport(id, data, period), [id, data, period]), scope = reportScope(id, data, periodLabel(period)), title = `${chosen.name}. ${scope}`;
  const choose = (next: ReportId) => setParams(old => { const p = new URLSearchParams(old); if (next === 'aging') p.delete('report'); else p.set('report', next); return p; });
  // Exports take every row of the report with the grid's own totals, not only the page on screen.
  async function save(kind: 'Excel' | 'CSV' | 'PDF') {
    setBusy(true);
    const name = reportFile(id, data, period), lines = [title, report.facts.join('. ')];
    try {
      if (kind === 'PDF') await grid.current!.pdfExport({ fileName: `${name}.pdf`, includeHiddenColumn: true, pageOrientation: 'Landscape', allowHorizontalOverflow: false, header: { fromTop: 0, height: 60, contents: lines.map((value, i) => ({ type: 'Text', value, position: { x: 0, y: i * 22 }, style: { fontSize: i ? 10 : 14 } })) } } as PdfExportProperties);
      else { const props: ExcelExportProperties = { fileName: `${name}.${kind === 'CSV' ? 'csv' : 'xlsx'}`, includeHiddenColumn: true, ...(kind === 'CSV' ? {} : { header: { headerRows: 3, rows: lines.map((value, i) => ({ cells: [{ colSpan: report.columns.length, value, style: { bold: !i } }] })) } }) }; await (kind === 'CSV' ? grid.current!.csvExport(props) : grid.current!.excelExport(props)); }
      notify(`${kind} file created with ${plural(report.rows.length, 'row')}.`);
    } catch { notify(`The ${kind} file could not be created. Try again.`); } finally { setBusy(false); }
  }
  return (
    <div className="page">
      <div className="page-header"><h1>Reports</h1><p>Evidence for month end and audit, ready to export.</p></div>
      <FilterBar title="Show" canReset={state.changed || id !== 'aging'} onReset={() => setParams({})}>
        <FilterField label="Report" htmlFor="report-choice"><DropDownListComponent id="report-choice" dataSource={REPORTS as unknown as { [key: string]: object }[]} fields={{ text: 'name', value: 'id' }} value={id} htmlAttributes={{ 'aria-label': 'Report' }} change={(e: ChangeEventArgs) => { if (e.isInteracted) choose(e.value as ReportId); }} /></FilterField>
        {id !== 'aging' && <PeriodField state={state} today={data.demoToday} />}
        <div className="report-actions">
          <ButtonComponent cssClass="e-outline icon-button" disabled={busy || !report.rows.length} onClick={() => void save('Excel')}><FileSpreadsheet size={16} aria-hidden="true" />Export Excel</ButtonComponent>
          <ButtonComponent cssClass="e-outline icon-button" disabled={busy || !report.rows.length} onClick={() => void save('CSV')}><FileText size={16} aria-hidden="true" />Export CSV</ButtonComponent>
          <ButtonComponent cssClass="e-outline icon-button" disabled={busy || !report.rows.length} onClick={() => void save('PDF')}><FileDown size={16} aria-hidden="true" />Export PDF</ButtonComponent>
        </div>
      </FilterBar>
      {report.rows.length ? <>
        <Panel title={report.chart.title} note={scope}><BarsChart key={id} id="report-chart" height={280} {...report.chart} />{report.key && <ul className="tone-key"><li><i className="is-neutral" />Not due</li><li><i className="is-danger" />Overdue</li></ul>}</Panel>
        <Panel title={chosen.name} note={<>{chosen.about}. Exports include every column. <span className="sum-line">{report.facts.map(f => <strong key={f}>{f}</strong>)}</span></>}>
          <GridComponent key={id} id="report-grid" ref={grid} dataSource={report.rows} columns={report.columns} allowPaging pageSettings={{ pageSize: 12, pageCount: 4 }} allowSorting allowSelection={false} allowTextWrap allowExcelExport allowPdfExport gridLines="Horizontal">
            {report.total && <AggregatesDirective><AggregateDirective><AggregateColumnsDirective><AggregateColumnDirective field={report.total.field} type="Sum" format={report.total.format} footerTemplate={totalTemplate} /></AggregateColumnsDirective></AggregateDirective></AggregatesDirective>}
            <Inject services={SERVICES} />
          </GridComponent>
        </Panel></> : <div className="app-empty"><h3>Nothing to report for {scope}</h3><p>Choose a longer period.</p><ButtonComponent onClick={() => setParams({})}>Reset filters</ButtonComponent></div>}
    </div>
  );
}
const totalTemplate = (props: { Sum?: string }) => <span>Total: {props.Sum}</span>;
