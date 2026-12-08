import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApprovals } from '../hooks/useApprovals.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { Input, Select } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { EXPENSE_CATEGORIES } from '../features/expenses/ExpenseForm.jsx';

const pageSize = 10;

function amount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function date(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : '—';
}

export function PendingApprovalsPage() {
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [applied, setApplied] = useState({});
  const [filterError, setFilterError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const invalidRange = Boolean(startDate && endDate && startDate > endDate);
  const params = useMemo(() => ({ page, limit: pageSize, ...applied }), [page, applied]);
  const resource = useApprovals(params);
  const expenses = resource.data?.expenses || [];
  const pagination = resource.data?.pagination;

  const applyFilters = (event) => {
    event.preventDefault();
    if (invalidRange) { setFilterError('Start date must be on or before end date.'); return; }
    setFilterError('');
    setPage(1);
    setApplied({
      ...(category ? { category } : {}), ...(employeeId.trim() ? { employeeId: employeeId.trim() } : {}),
      ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {})
    });
  };

  const clearFilters = () => {
    setCategory(''); setEmployeeId(''); setStartDate(''); setEndDate(''); setFilterError(''); setApplied({}); setPage(1);
  };

  return <div className="space-y-6">
    <PageHeader eyebrow="Manager workspace" title="Pending Approvals" description="Review employee expense submissions in queue order, oldest first."/>
    {notice && <Alert tone="success" title="Review completed" onDismiss={() => setNotice('')}>{notice}</Alert>}
    {filterError && <Alert tone="danger" title="Check the selected dates" onDismiss={() => setFilterError('')}>{filterError}</Alert>}

    <Card className="p-4 sm:p-5"><form onSubmit={applyFilters} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Select name="pending-category" label="Category" value={category} onChange={(event) => setCategory(event.target.value)} options={[{ value: '', label: 'All categories' }, ...EXPENSE_CATEGORIES]}/>
      <Input name="pending-employee-id" label="Employee ID" placeholder="Exact employee ID" value={employeeId} maxLength={50} onChange={(event) => setEmployeeId(event.target.value)}/>
      <Input name="pending-start-date" label="Expense from" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)}/>
      <Input name="pending-end-date" label="Expense to" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)}/>
      <div className="flex gap-2"><Button type="submit" className="flex-1">Apply filters</Button><Button type="button" variant="secondary" onClick={clearFilters}>Clear</Button></div>
    </form></Card>

    <Card>
      {resource.isLoading ? <div className="space-y-3 p-6" role="status" aria-label="Loading pending approvals">{[1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-slate-100"/>)}</div>
        : resource.error ? <div className="p-6"><p className="text-sm font-medium text-danger">{resource.error.message || 'Unable to load pending approvals.'}</p><Button variant="secondary" size="sm" className="mt-3" onClick={resource.refetch}>Try again</Button></div>
          : expenses.length === 0 ? <EmptyState title="No pending expenses" description="There are no expenses waiting for review with the selected filters." icon="check"/>
            : <div className="overflow-x-auto"><table className="w-full min-w-[1160px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Employee</th><th className="px-4 py-3">Employee ID</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Expense</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Expense date</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 sm:px-6">Action</th></tr></thead><tbody className="divide-y divide-line">{expenses.map((expense) => <tr key={expense.expenseId} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-medium text-ink sm:px-6">{expense.employee?.fullName || 'Employee'}</td><td className="px-4 py-4 text-slate-600">{expense.employee?.employeeId || '—'}</td><td className="px-4 py-4 text-slate-600">{expense.employee?.department || '—'}</td><td className="max-w-52 truncate px-4 py-4 text-slate-700">{expense.title}</td><td className="px-4 py-4 text-slate-600">{expense.category?.replaceAll('_', ' ')}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{amount(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{date(expense.expenseDate)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{date(expense.submittedAt)}</td><td className="px-4 py-4"><ExpenseStatusBadge status={expense.status}/></td><td className="px-5 py-4 sm:px-6"><Link to={`/manager/review-queue/${expense.expenseId}`} className="whitespace-nowrap text-xs font-semibold text-brand-700 hover:underline">Review details</Link></td></tr>)}</tbody></table></div>}
      {pagination && !resource.isLoading && !resource.error && pagination.totalItems > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 sm:px-6"><p className="text-xs text-muted">Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} pending expenses · oldest first</p><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(current - 1, 1))}>Previous</Button><Button variant="secondary" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>}
    </Card>
  </div>;
}
