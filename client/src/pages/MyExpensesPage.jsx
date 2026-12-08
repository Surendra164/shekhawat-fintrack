import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useExpenses } from '../hooks/useExpenses.js';
import { deleteExpense } from '../services/expenseService.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { Input, Select } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { EXPENSE_CATEGORIES } from '../features/expenses/ExpenseForm.jsx';

const limit = 10;
const statusOptions = [
  { value: '', label: 'All statuses' }, { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }
];

function amount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function date(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : '—';
}

export function MyExpensesPage() {
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [querySearch, setQuerySearch] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [duplicateWarning, setDuplicateWarning] = useState(location.state?.duplicateWarning || null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [mutationError, setMutationError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setQuerySearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const params = useMemo(() => ({
    page, limit, sortBy: 'createdAt', sortOrder: 'desc',
    ...(status ? { status } : {}), ...(category ? { category } : {}),
    ...(!invalidDateRange && startDate ? { startDate } : {}), ...(!invalidDateRange && endDate ? { endDate } : {}),
    ...(querySearch ? { search: querySearch } : {})
  }), [page, status, category, startDate, endDate, invalidDateRange, querySearch]);
  const expenses = useExpenses(params);
  const items = expenses.data?.expenses || [];
  const pagination = expenses.data?.pagination;

  const changeFilter = (setter) => (value) => { setter(value); setPage(1); };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setMutationError('');
    try {
      await deleteExpense(deleteTarget.id);
      const wasLastItemOnPage = items.length === 1 && page > 1;
      setDeleteTarget(null);
      if (wasLastItemOnPage) setPage((current) => Math.max(current - 1, 1));
      else expenses.refetch();
    } catch (error) {
      setMutationError(error.apiError?.message || error.message || 'Unable to delete this expense.');
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return <div className="space-y-6">
    <PageHeader eyebrow="My expenses" title="My Expenses" description="Review and manage your submitted expenses." action={<Link to="/employee/expenses/new" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-900">Submit New Expense</Link>}/>

    {notice && <Alert tone="success" title="Expense update complete" onDismiss={() => setNotice('')}>{notice}</Alert>}
    {duplicateWarning && <Alert tone="warning" title="Possible duplicate expense" onDismiss={() => setDuplicateWarning(null)}>{duplicateWarning.message || 'A similar expense was found. Your expense was still submitted.'}</Alert>}
    {mutationError && <Alert tone="danger" title="Expense action failed" onDismiss={() => setMutationError('')}>{mutationError}</Alert>}

    <Card className="p-4 sm:p-5"><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Input label="Search" name="expense-search" placeholder="Title or vendor" value={search} onChange={(event) => changeFilter(setSearch)(event.target.value)}/>
      <Select label="Status" name="expense-status-filter" value={status} onChange={(event) => changeFilter(setStatus)(event.target.value)} options={statusOptions}/>
      <Select label="Category" name="expense-category-filter" value={category} onChange={(event) => changeFilter(setCategory)(event.target.value)} options={[{ value: '', label: 'All categories' }, ...EXPENSE_CATEGORIES]}/>
      <Input label="From date" name="start-date-filter" type="date" value={startDate} onChange={(event) => changeFilter(setStartDate)(event.target.value)}/>
      <Input label="To date" name="end-date-filter" type="date" value={endDate} onChange={(event) => changeFilter(setEndDate)(event.target.value)}/>
    </div>{invalidDateRange && <p role="alert" className="mt-3 text-xs font-medium text-danger">The start date must be on or before the end date.</p>}</Card>

    <Card>
      {expenses.isLoading ? <div className="space-y-3 p-6" role="status" aria-label="Loading expenses">{[1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-slate-100"/>)}</div>
        : expenses.error ? <div className="p-6"><p className="text-sm font-medium text-danger">{expenses.error.message || 'Unable to load your expenses.'}</p><Button variant="secondary" size="sm" className="mt-3" onClick={expenses.refetch}>Try again</Button></div>
          : items.length === 0 ? <EmptyState title="No expenses found" description="Adjust your filters or submit a new expense to get started." action={<Link to="/employee/expenses/new" className="text-sm font-semibold text-brand-700 hover:underline">Submit an expense</Link>}/>
            : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Expense Title</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Expense Date</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 sm:px-6">Actions</th></tr></thead><tbody className="divide-y divide-line">{items.map((expense) => <tr key={expense.id} className="hover:bg-slate-50/70"><td className="max-w-56 truncate px-5 py-4 font-medium text-ink sm:px-6">{expense.title}</td><td className="px-4 py-4 text-slate-600">{expense.category?.replaceAll('_', ' ')}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{amount(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{date(expense.expenseDate)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{date(expense.createdAt)}</td><td className="px-4 py-4"><ExpenseStatusBadge status={expense.status}/></td><td className="whitespace-nowrap px-5 py-4 sm:px-6"><div className="flex items-center gap-3"><Link to={`/employee/expenses/${expense.id}`} className="text-xs font-semibold text-brand-700 hover:underline">Details</Link>{expense.status === 'PENDING' && <><Link to={`/employee/expenses/${expense.id}?edit=1`} className="text-xs font-semibold text-brand-700 hover:underline">Edit</Link><button type="button" onClick={() => setDeleteTarget(expense)} className="text-xs font-semibold text-danger hover:underline">Delete</button></>}</div></td></tr>)}</tbody></table></div>}
      {pagination && !expenses.isLoading && !expenses.error && pagination.totalItems > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 sm:px-6"><p className="text-xs text-muted">Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} expenses</p><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(current - 1, 1))}>Previous</Button><Button variant="secondary" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>}
    </Card>

    <ConfirmDialog open={Boolean(deleteTarget)} title="Delete pending expense?" description={deleteTarget ? `“${deleteTarget.title}” will be permanently deleted. This action cannot be undone.` : ''} confirmLabel="Delete expense" onCancel={() => !isDeleting && setDeleteTarget(null)} onConfirm={confirmDelete} isLoading={isDeleting}/>
  </div>;
}
