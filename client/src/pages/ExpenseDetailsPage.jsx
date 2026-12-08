import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApiResource } from '../hooks/useApiResource.js';
import { deleteExpense, getExpenseById, updateExpense } from '../services/expenseService.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { ExpenseForm } from '../features/expenses/ExpenseForm.jsx';

function amount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function date(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value)) : '—';
}

function DetailField({ label, children, className = '' }) {
  return <div className={className}><dt className="text-xs font-medium text-muted">{label}</dt><dd className="mt-1.5 break-words text-sm font-medium text-ink">{children || '—'}</dd></div>;
}

export function ExpenseDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [editOpen, setEditOpen] = useState(searchParams.get('edit') === '1');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [actionError, setActionError] = useState('');
  const loader = useCallback(() => getExpenseById(id), [id]);
  const resource = useApiResource(loader, {});
  const expense = resource.data?.expense;

  useEffect(() => {
    if (searchParams.get('edit') === '1' && expense?.status === 'PENDING') setEditOpen(true);
  }, [searchParams, expense?.status]);

  const closeEdit = () => {
    setEditOpen(false);
    navigate(`/employee/expenses/${id}`, { replace: true });
  };

  const saveChanges = async (changes, file) => {
    setActionError('');
    try {
      const result = await updateExpense(id, { ...changes, ...(file ? { billImage: file } : {}) });
      setNotice('Expense changes saved successfully.');
      setDuplicateWarning(result?.duplicateWarning?.message || '');
      setEditOpen(false);
      navigate(`/employee/expenses/${id}`, { replace: true });
      resource.refetch();
    } catch (error) {
      if (error.apiError?.status === 409 || error.apiError?.status === 404) resource.refetch();
      throw error;
    }
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    setActionError('');
    try {
      await deleteExpense(id);
      navigate('/employee/expenses', { replace: true, state: { notice: 'Pending expense deleted successfully.' } });
    } catch (error) {
      setActionError(error.apiError?.message || error.message || 'Unable to delete this expense.');
      setDeleteOpen(false);
      if (error.apiError?.status === 409 || error.apiError?.status === 404) resource.refetch();
    } finally {
      setIsDeleting(false);
    }
  };

  if (resource.isLoading) return <div className="space-y-4"><div className="h-9 w-64 animate-pulse rounded bg-slate-100"/><Card className="space-y-4 p-6"><div className="h-5 w-1/3 animate-pulse rounded bg-slate-100"/><div className="h-40 animate-pulse rounded-xl bg-slate-100"/></Card></div>;
  if (resource.error || !expense) return <div className="space-y-5"><PageHeader eyebrow="My expenses" title="Expense Details" description="View details for one of your expenses."/><Card className="p-5 sm:p-7"><EmptyState title={resource.error?.status === 404 ? 'Expense not found' : 'Unable to load expense'} description={resource.error?.message || 'The expense may have been removed or is not available to your account.'} icon="receipt" action={<div className="flex flex-wrap justify-center gap-3"><Button variant="secondary" onClick={resource.refetch}>Try again</Button><Link to="/employee/expenses" className="inline-flex min-h-11 items-center rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900">Back to My Expenses</Link></div>}/></Card></div>;

  const canEdit = expense.status === 'PENDING';

  return <div className="space-y-6">
    <PageHeader eyebrow="My expenses" title="Expense Details" description="View the information and review status for this expense." action={<div className="flex flex-wrap gap-2"><Link to="/employee/expenses" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-slate-50">Back to My Expenses</Link>{canEdit && <Button onClick={() => setEditOpen(true)}>Edit Expense</Button>}</div>}/>
    {notice && <Alert tone="success" title="Expense updated" onDismiss={() => setNotice('')}>{notice}</Alert>}
    {duplicateWarning && <Alert tone="warning" title="Possible duplicate expense" onDismiss={() => setDuplicateWarning('')}>{duplicateWarning}</Alert>}
    {actionError && <Alert tone="danger" title="Expense action failed" onDismiss={() => setActionError('')}>{actionError}</Alert>}

    <Card className="overflow-hidden"><div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-5 sm:px-7"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Expense title</p><h2 className="mt-1.5 break-words text-xl font-bold tracking-tight text-ink">{expense.title}</h2><p className="mt-1 text-xs text-muted">Submitted {date(expense.createdAt)}</p></div><ExpenseStatusBadge status={expense.status}/></div>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-6 px-5 py-6 sm:grid-cols-2 sm:px-7 lg:grid-cols-3">
        <DetailField label="Category">{expense.category?.replaceAll('_', ' ')}</DetailField>
        <DetailField label="Amount">{amount(expense.amount)}</DetailField>
        <DetailField label="Expense date">{date(expense.expenseDate)}</DetailField>
        <DetailField label="Vendor">{expense.vendor}</DetailField>
        <DetailField label="Payment method">{expense.paymentMethod?.replaceAll('_', ' ')}</DetailField>
        <DetailField label="Receipt number">{expense.receiptNumber}</DetailField>
        <DetailField label="Description" className="sm:col-span-2 lg:col-span-3">{expense.description}</DetailField>
        <DetailField label="Review date">{date(expense.reviewedAt)}</DetailField>
        <DetailField label="Manager comment" className="sm:col-span-2">{expense.managerComment}</DetailField>
      </dl>
      {expense.billImage?.secureUrl && <div className="border-t border-line px-5 py-5 sm:px-7"><h3 className="mb-3 text-sm font-semibold text-ink">Bill image</h3><a href={expense.billImage.secureUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-start gap-3 rounded-xl border border-line bg-slate-50 p-3 hover:border-brand-500"><img src={expense.billImage.secureUrl} alt="Expense bill receipt" className="size-28 rounded-lg border border-line bg-white object-cover"/><span className="pt-1 text-xs font-semibold text-brand-700">Open receipt image in a new tab</span></a></div>}
      {canEdit && <div className="flex justify-end border-t border-line px-5 py-4 sm:px-7"><Button variant="danger" onClick={() => setDeleteOpen(true)}>Delete Pending Expense</Button></div>}
    </Card>

    <Modal open={editOpen && canEdit} onClose={closeEdit} title="Edit Pending Expense" description="Update the expense details or replace/remove its receipt image." size="lg"><ExpenseForm key={`${expense.id}-${expense.updatedAt}`} expense={expense} onSubmit={saveChanges} onCancel={closeEdit} submitLabel="Save Changes"/></Modal>
    <ConfirmDialog open={deleteOpen} title="Delete pending expense?" description={`“${expense.title}” will be permanently deleted. This action cannot be undone.`} confirmLabel="Delete expense" onCancel={() => !isDeleting && setDeleteOpen(false)} onConfirm={confirmDelete} isLoading={isDeleting}/>
  </div>;
}
