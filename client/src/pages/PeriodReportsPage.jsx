import { useCallback, useMemo, useState } from 'react';
import { useApiResource } from '../hooks/useApiResource.js';
import { getMonthlyReports, getYearlyReports } from '../services/reportService.js';
import { Card } from '../components/ui/Card.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { CATEGORY_OPTIONS, EMPTY_FILTERS, PeriodBars, ReportFilterBar, ReportNavigation, ReportState, STATUS_OPTIONS, formatAmount, useReportFilterState } from '../features/reports/ReportComponents.jsx';

const fields = [
  { name: 'year', label: 'Year', type: 'number', min: 1900, max: 9999, step: 1 },
  { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'department', label: 'Department', maxLength: 100 }, { name: 'employeeId', label: 'Employee ID', maxLength: 50 },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORY_OPTIONS },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS }
];
const currentYear = new Date().getUTCFullYear();

export function PeriodReportsPage({ basePath = '/admin/reports' }) {
  const [period, setPeriod] = useState('monthly');
  const filters = useReportFilterState({ year: String(currentYear) });
  const params = useMemo(() => filters.applied, [filters.applied]);
  const loader = useCallback((query) => period === 'monthly' ? getMonthlyReports(query) : getYearlyReports(query), [period]);
  const resource = useApiResource(loader, params);
  const items = period === 'monthly' ? (resource.data?.months || []) : (resource.data?.years || []);
  const chartItems = items.map((item) => ({ ...item, periodLabel: period === 'monthly' ? `${item.monthName?.slice(0, 3)} ${String(item.year).slice(-2)}` : String(item.year) }));

  const switchPeriod = (next) => {
    setPeriod(next);
    filters.setPage(1);
  };
  const setPeriodDraft = (update) => filters.setDraft((current) => {
    const next = typeof update === 'function' ? update(current) : update;
    const selectedYear = next.year && next.year !== current.year;
    const selectedDate = (next.startDate && next.startDate !== current.startDate) || (next.endDate && next.endDate !== current.endDate);
    return selectedYear ? { ...next, startDate: '', endDate: '' } : selectedDate ? { ...next, year: '' } : next;
  });

  return <div className="space-y-6"><PageHeader eyebrow="Organization reports" title="Monthly & Yearly Reports" description="Review expense counts and status totals by expense date."/><ReportNavigation basePath={basePath}/>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Report period"><button type="button" aria-pressed={period === 'monthly'} onClick={() => switchPeriod('monthly')} className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${period === 'monthly' ? 'bg-brand-900 text-white' : 'border border-line bg-white text-slate-600 hover:text-brand-700'}`}>Monthly</button><button type="button" aria-pressed={period === 'yearly'} onClick={() => switchPeriod('yearly')} className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${period === 'yearly' ? 'bg-brand-900 text-white' : 'border border-line bg-white text-slate-600 hover:text-brand-700'}`}>Yearly</button></div>
    <ReportFilterBar draft={filters.draft} setDraft={setPeriodDraft} fields={fields} onApply={() => filters.apply({ yearDatesMutuallyExclusive: true })} onClear={() => filters.clear({ year: String(currentYear) })} error={filters.error}/>
    <p className="text-xs text-muted">A year and date range cannot be combined. Select a complete date range for zero-filled periods across that range; selecting a year returns all 12 months or that year’s total.</p>

    <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">{period === 'monthly' ? 'Monthly expense amount' : 'Yearly expense amount'}</h2><p className="mt-1 text-xs text-muted">Amounts are grouped by UTC expense date.</p></div><ReportState resource={resource} retry={resource.refetch} empty={!items.length}><div className="p-5 sm:p-6"><PeriodBars items={chartItems} labelKey="periodLabel" valueKey="totalExpenseAmount" name={`${period} expense totals`}/></div></ReportState></Card>

    <Card><ReportState resource={resource} retry={resource.refetch} empty={!items.length}><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">{period === 'monthly' ? 'Month' : 'Year'}</th><th className="px-4 py-3">Expenses</th><th className="px-4 py-3">Total amount</th><th className="px-4 py-3">Pending (count · amount)</th><th className="px-4 py-3">Approved (count · amount)</th><th className="px-5 py-3 sm:px-6">Rejected (count · amount)</th></tr></thead><tbody className="divide-y divide-line">{items.map((item) => <tr key={period === 'monthly' ? `${item.year}-${item.month}` : item.year}><td className="px-5 py-4 font-medium text-ink sm:px-6">{period === 'monthly' ? `${item.monthName} ${item.year}` : item.year}</td><td className="px-4 py-4">{formatAmount(item.totalExpenseCount)}</td><td className="px-4 py-4 font-semibold">{formatAmount(item.totalExpenseAmount)}</td><td className="px-4 py-4 text-amber-700">{formatAmount(item.pendingExpenseCount)} · {formatAmount(item.pendingExpenseAmount)}</td><td className="px-4 py-4 text-emerald-700">{formatAmount(item.approvedExpenseCount)} · {formatAmount(item.approvedExpenseAmount)}</td><td className="px-5 py-4 text-rose-700 sm:px-6">{formatAmount(item.rejectedExpenseCount)} · {formatAmount(item.rejectedExpenseAmount)}</td></tr>)}</tbody></table></div></ReportState></Card>
  </div>;
}
