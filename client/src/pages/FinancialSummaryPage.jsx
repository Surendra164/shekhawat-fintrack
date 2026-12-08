import { useCallback, useMemo } from 'react';
import { useApiResource } from '../hooks/useApiResource.js';
import { getFinancialSummary } from '../services/reportService.js';
import { Card } from '../components/ui/Card.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { CATEGORY_OPTIONS, ReportFilterBar, ReportNavigation, ReportState, STATUS_OPTIONS, SummaryMetric, formatAmount, useReportFilterState } from '../features/reports/ReportComponents.jsx';

const fields = [
  { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'department', label: 'Department', maxLength: 100 }, { name: 'employeeId', label: 'Employee ID', maxLength: 50 },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORY_OPTIONS },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS }
];
const statuses = [
  { key: 'pending', label: 'Pending', color: 'bg-amber-400', tone: 'text-amber-700' },
  { key: 'approved', label: 'Approved', color: 'bg-emerald-500', tone: 'text-emerald-700' },
  { key: 'rejected', label: 'Rejected', color: 'bg-rose-500', tone: 'text-rose-700' }
];

export function FinancialSummaryPage({ basePath = '/admin/reports' }) {
  const filters = useReportFilterState();
  const params = useMemo(() => filters.applied, [filters.applied]);
  const loader = useCallback((query) => getFinancialSummary(query), []);
  const resource = useApiResource(loader, params);
  const data = !resource.isLoading && !resource.error ? resource.data : null;
  const overall = data?.overall;
  const maxCount = Math.max(...statuses.map((item) => data?.statusSummary?.[item.key]?.count || 0), 1);

  return <div className="space-y-6"><PageHeader eyebrow="Organization reports" title="Financial Summary" description="Review filtered company spending, averages and status totals."/><ReportNavigation basePath={basePath}/><ReportFilterBar draft={filters.draft} setDraft={filters.setDraft} fields={fields} onApply={() => filters.apply()} onClear={() => filters.clear()} error={filters.error}/>
    <Card><ReportState resource={resource} retry={resource.refetch}><div className="space-y-6 p-5 sm:p-6">
      <section aria-label="Overall financial totals" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-3"><SummaryMetric label="Total expenses" value={formatAmount(overall?.totalExpenseCount)}/><SummaryMetric label="Total amount" value={formatAmount(overall?.totalExpenseAmount)}/><SummaryMetric label="Average expense" value={formatAmount(overall?.averageExpenseAmount)}/><SummaryMetric label="Highest expense" value={formatAmount(overall?.highestExpenseAmount)}/><SummaryMetric label="Lowest expense" value={formatAmount(overall?.lowestExpenseAmount)}/></section>
      <section><div className="mb-4"><h2 className="text-sm font-semibold text-ink">Status summary</h2><p className="mt-1 text-xs text-muted">Counts, amounts and shares of the filtered expense count.</p></div><div className="space-y-5">{statuses.map((status) => { const row = data?.statusSummary?.[status.key] || { count: 0, amount: 0, percentage: 0 }; return <div key={status.key}><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className={`font-semibold ${status.tone}`}>{status.label}</span><span className="text-slate-700">{formatAmount(row.count)} expenses · {formatAmount(row.amount)} · {row.percentage}%</span></div><div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${status.color}`} style={{ width: `${Math.min((row.count / maxCount) * 100, 100)}%` }}/></div></div>; })}</div></section>
      {overall?.totalExpenseCount === 0 && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-muted">No expenses match the selected filters. Summary totals are zero.</p>}
    </div></ReportState></Card>
  </div>;
}
