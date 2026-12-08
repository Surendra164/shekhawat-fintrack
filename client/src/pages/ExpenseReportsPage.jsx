import { useMemo, useState } from 'react';
import { useReports } from '../hooks/useReports.js';
import { downloadExpenseCsv, downloadExpenseExcel } from '../services/reportService.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { CATEGORY_OPTIONS, EMPTY_FILTERS, ReportFilterBar, ReportNavigation, ReportPagination, ReportState, SummaryMetric, buildFilters, formatAmount, formatDate, reportCategory, useReportFilterState } from '../features/reports/ReportComponents.jsx';

const filterFields = [
  { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'employeeId', label: 'Employee ID', maxLength: 50 }, { name: 'department', label: 'Department', maxLength: 100 },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORY_OPTIONS },
  { name: 'status', label: 'Status', type: 'select', options: [{ value: '', label: 'All statuses' }, { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }] }
];

export function ExpenseReportsPage({ basePath = '/admin/reports' }) {
  const filters = useReportFilterState(EMPTY_FILTERS);
  const params = useMemo(() => ({ page: filters.page, limit: 20, ...filters.applied }), [filters.page, filters.applied]);
  const resource = useReports(params);
  const [exporting, setExporting] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [exportError, setExportError] = useState('');
  const summary = !resource.isLoading && !resource.error ? resource.data?.summary : null;
  const rows = resource.data?.expenses || [];

  const runExport = async (format) => {
    if (exporting) return;
    setExporting(format); setExportError(''); setFeedback(null);
    try {
      const download = format === 'csv' ? downloadExpenseCsv : downloadExpenseExcel;
      const result = await download(buildFilters(filters.applied));
      setFeedback(`${format.toUpperCase()} report downloaded: ${result.filename}`);
    } catch (error) {
      setExportError(error.apiError?.message || error.message || 'Unable to export the filtered report.');
    } finally { setExporting(''); }
  };

  return <div className="space-y-6">
    <PageHeader eyebrow="Organization reports" title="Expense Reports" description="Review company expense records and filtered totals."/>
    <ReportNavigation basePath={basePath}/>
    <ReportFilterBar draft={filters.draft} setDraft={filters.setDraft} fields={filterFields} onApply={() => filters.apply()} onClear={() => filters.clear()} error={filters.error}/>
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted">Exports include every record matching the applied filters, across all pages.</p><div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" disabled={Boolean(exporting)} onClick={() => runExport('csv')}>{exporting === 'csv' ? 'Preparing CSV…' : 'Download CSV'}</Button><Button variant="secondary" size="sm" disabled={Boolean(exporting)} onClick={() => runExport('excel')}>{exporting === 'excel' ? 'Preparing Excel…' : 'Download Excel'}</Button></div></div>
    {exportError && <Alert tone="danger" title="Export failed" onDismiss={() => setExportError('')}>{exportError}</Alert>}
    {feedback && <Alert tone="success" title="Export complete" onDismiss={() => setFeedback(null)}>{feedback}</Alert>}

    {summary && <section aria-label="Filtered report totals" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-3"><SummaryMetric label="Total expenses" value={formatAmount(summary.totalExpenseCount)}/><SummaryMetric label="Total amount" value={formatAmount(summary.totalExpenseAmount)}/><SummaryMetric label="Pending expenses" value={formatAmount(summary.pendingExpenseCount)} detail={`${formatAmount(summary.pendingExpenseAmount)} amount`} tone="text-amber-700"/><SummaryMetric label="Approved expenses" value={formatAmount(summary.approvedExpenseCount)} detail={`${formatAmount(summary.approvedExpenseAmount)} amount`} tone="text-emerald-700"/><SummaryMetric label="Rejected expenses" value={formatAmount(summary.rejectedExpenseCount)} detail={`${formatAmount(summary.rejectedExpenseAmount)} amount`} tone="text-rose-700"/></section>}

    <Card><ReportState resource={resource} retry={resource.refetch} empty={rows.length === 0}><div className="overflow-x-auto"><table className="w-full min-w-[1060px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Employee</th><th className="px-4 py-3">Employee ID</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Expense title</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Expense date</th><th className="px-5 py-3 sm:px-6">Status</th></tr></thead><tbody className="divide-y divide-line">{rows.map((expense) => <tr key={expense.expenseId} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-medium text-ink sm:px-6">{expense.employee?.fullName || '—'}</td><td className="px-4 py-4 text-slate-600">{expense.employee?.employeeId || '—'}</td><td className="px-4 py-4 text-slate-600">{expense.employee?.department || '—'}</td><td className="max-w-56 truncate px-4 py-4 text-slate-700">{expense.title}</td><td className="px-4 py-4 text-slate-600">{reportCategory(expense.category)}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{formatAmount(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{formatDate(expense.expenseDate)}</td><td className="px-5 py-4 sm:px-6"><ExpenseStatusBadge status={expense.status}/></td></tr>)}</tbody></table></div></ReportState><ReportPagination pagination={resource.data?.pagination} page={filters.page} setPage={filters.setPage}/></Card>
  </div>;
}
