import { useCallback, useMemo } from 'react';
import { useApiResource } from '../hooks/useApiResource.js';
import { getDepartmentReports } from '../services/reportService.js';
import { Card } from '../components/ui/Card.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { CATEGORY_OPTIONS, ReportFilterBar, ReportNavigation, ReportPagination, ReportState, STATUS_OPTIONS, formatAmount, useReportFilterState } from '../features/reports/ReportComponents.jsx';

const fields = [
  { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'department', label: 'Department', maxLength: 100 },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORY_OPTIONS },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
  { name: 'sortBy', label: 'Sort by', type: 'select', options: [{ value: 'totalAmount', label: 'Total amount' }, { value: 'totalCount', label: 'Expense count' }, { value: 'department', label: 'Department' }] },
  { name: 'sortOrder', label: 'Sort order', type: 'select', options: [{ value: 'desc', label: 'Descending' }, { value: 'asc', label: 'Ascending' }] }
];

export function DepartmentReportsPage({ basePath = '/admin/reports' }) {
  const filters = useReportFilterState({ sortBy: 'totalAmount', sortOrder: 'desc' });
  const params = useMemo(() => ({ page: filters.page, limit: 20, ...filters.applied }), [filters.page, filters.applied]);
  const loader = useCallback((query) => getDepartmentReports(query), []);
  const resource = useApiResource(loader, params);
  const rows = resource.data?.departments || [];

  return <div className="space-y-6"><PageHeader eyebrow="Organization reports" title="Department-wise Reports" description="Compare department expense totals and status breakdowns."/><ReportNavigation basePath={basePath}/><ReportFilterBar draft={filters.draft} setDraft={filters.setDraft} fields={fields} onApply={() => filters.apply()} onClear={() => filters.clear({ sortBy: 'totalAmount', sortOrder: 'desc' })} error={filters.error}/>
    <Card><ReportState resource={resource} retry={resource.refetch} empty={rows.length === 0}><div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Department</th><th className="px-4 py-3">Employees</th><th className="px-4 py-3">Expenses</th><th className="px-4 py-3">Total amount</th><th className="px-4 py-3">Pending (count · amount)</th><th className="px-4 py-3">Approved (count · amount)</th><th className="px-5 py-3 sm:px-6">Rejected (count · amount)</th></tr></thead><tbody className="divide-y divide-line">{rows.map((row) => <tr key={row.department} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-medium text-ink sm:px-6">{row.department}</td><td className="px-4 py-4 text-slate-600">{formatAmount(row.employeeCount)}</td><td className="px-4 py-4 text-slate-700">{formatAmount(row.totalExpenseCount)}</td><td className="px-4 py-4 font-semibold text-ink">{formatAmount(row.totalExpenseAmount)}</td><td className="px-4 py-4 text-amber-700">{formatAmount(row.pendingExpenseCount)} · {formatAmount(row.pendingExpenseAmount)}</td><td className="px-4 py-4 text-emerald-700">{formatAmount(row.approvedExpenseCount)} · {formatAmount(row.approvedExpenseAmount)}</td><td className="px-5 py-4 text-rose-700 sm:px-6">{formatAmount(row.rejectedExpenseCount)} · {formatAmount(row.rejectedExpenseAmount)}</td></tr>)}</tbody></table></div></ReportState><ReportPagination pagination={resource.data?.pagination} page={filters.page} setPage={filters.setPage}/></Card>
  </div>;
}
