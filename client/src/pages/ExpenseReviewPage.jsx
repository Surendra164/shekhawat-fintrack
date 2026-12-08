import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { approveExpense, getExpenseReviewDetails, getExpenseReviewHistory, rejectExpense } from '../services/approvalService.js';
import { useApiResource } from '../hooks/useApiResource.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Textarea } from '../components/ui/Textarea.jsx';

function amount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function date(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value)) : '—';
}

function DetailField({ label, children, className = '' }) {
  return <div className={className}><dt className="text-xs font-medium text-muted">{label}</dt><dd className="mt-1.5 break-words text-sm font-medium text-ink">{children || '—'}</dd></div>;
}

function ResourceFeedback({ resource, retry, title }) {
  if (resource.isLoading) return <div className="space-y-3 p-5" role="status" aria-label={`Loading ${title}`}><div className="h-4 w-2/5 animate-pulse rounded bg-slate-100"/><div className="h-16 animate-pulse rounded-xl bg-slate-100"/></div>;
  if (resource.error) return <div className="p-5"><p className="text-sm font-medium text-danger">{resource.error.message || `Unable to load ${title}.`}</p><Button variant="secondary" size="sm" className="mt-3" onClick={retry}>Try again</Button></div>;
  return null;
}

export function ExpenseReviewPage() {
  const { expenseId } = useParams();
  const navigate = useNavigate();
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [actionError, setActionError] = useState('');
  const [isApproving, setIsApproving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);

  const detailLoader = useCallback(() => getExpenseReviewDetails(expenseId), [expenseId]);
  const historyLoader = useCallback(() => getExpenseReviewHistory(expenseId), [expenseId]);
  const detail = useApiResource(detailLoader, {});
  const history = useApiResource(historyLoader, {});
  const expense = detail.data?.expense;
  const isPending = expense?.status === 'PENDING';

  const refreshAfterConflict = () => { detail.refetch(); history.refetch(); };

  const handleApprove = async () => {
    if (isApproving) return;
    setIsApproving(true);
    setActionError('');
    try {
      await approveExpense(expenseId);
      setApproveOpen(false);
      navigate('/manager/review-queue', { replace: true, state: { notice: `“${expense.title}” was approved.` } });
    } catch (error) {
      setApproveOpen(false);
      setActionError(error.apiError?.message || error.message || 'Unable to approve this expense.');
      if (error.apiError?.status === 409 || error.apiError?.status === 404) refreshAfterConflict();
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = async (event) => {
    event.preventDefault();
    if (isRejecting) return;
    const trimmedComment = comment.trim();
    if (!trimmedComment) { setCommentError('A rejection comment is required.'); return; }
    if (trimmedComment.length > 1000) { setCommentError('Comment must be 1000 characters or fewer.'); return; }
    setCommentError('');
    setRejectError('');
    setActionError('');
    setIsRejecting(true);
    try {
      await rejectExpense(expenseId, trimmedComment);
      setRejectOpen(false);
      navigate('/manager/review-queue', { replace: true, state: { notice: `“${expense.title}” was rejected.` } });
    } catch (error) {
      const fields = error.apiError?.fieldErrors || {};
      setCommentError(fields.managerComment || '');
      if (error.apiError?.status === 409 || error.apiError?.status === 404) {
        setRejectOpen(false);
        setActionError(error.apiError.message || 'This expense is no longer pending.');
        refreshAfterConflict();
      } else {
        setRejectError(error.apiError?.message || error.message || 'Unable to reject this expense.');
      }
    } finally {
      setIsRejecting(false);
    }
  };

  if (detail.isLoading) return <div className="space-y-4"><div className="h-9 w-64 animate-pulse rounded bg-slate-100"/><Card className="space-y-4 p-6"><div className="h-5 w-1/3 animate-pulse rounded bg-slate-100"/><div className="h-40 animate-pulse rounded-xl bg-slate-100"/></Card></div>;
  if (detail.error || !expense) return <div className="space-y-5"><PageHeader eyebrow="Manager workspace" title="Expense Review" description="Review the submitted expense and available decision details."/><Card className="p-5 sm:p-7"><EmptyState title={detail.error?.status === 400 ? 'Invalid expense reference' : detail.error?.status === 404 ? 'Expense not found' : 'Unable to load expense'} description={detail.error?.message || 'The requested expense is not available.'} icon="receipt" action={<div className="flex flex-wrap justify-center gap-3"><Button variant="secondary" onClick={detail.refetch}>Try again</Button><Link to="/manager/review-queue" className="inline-flex min-h-11 items-center rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900">Back to Pending Approvals</Link></div>}/></Card></div>;

  const events = history.data?.reviewHistory || [];
  const reviewEvent = events[0];

  return <div className="space-y-6">
    <PageHeader eyebrow="Manager workspace" title="Expense Review" description="Inspect the expense and its available review record." action={<Link to="/manager/review-queue" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-slate-50">Back to Pending Approvals</Link>}/>
    {actionError && <Alert tone="danger" title="Review action failed" onDismiss={() => setActionError('')}>{actionError}</Alert>}

    <Card className="overflow-hidden"><div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-5 sm:px-7"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Expense title</p><h2 className="mt-1.5 break-words text-xl font-bold tracking-tight text-ink">{expense.title}</h2><p className="mt-1 text-xs text-muted">Submitted {date(expense.submittedAt)}</p></div><ExpenseStatusBadge status={expense.status}/></div>
      <div className="border-b border-line bg-slate-50/70 px-5 py-5 sm:px-7"><h3 className="mb-4 text-sm font-semibold text-ink">Employee</h3><dl className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"><DetailField label="Full name">{expense.employee?.fullName}</DetailField><DetailField label="Employee ID">{expense.employee?.employeeId}</DetailField><DetailField label="Department">{expense.employee?.department}</DetailField><DetailField label="Designation">{expense.employee?.designation}</DetailField></dl></div>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-6 px-5 py-6 sm:grid-cols-2 sm:px-7 lg:grid-cols-3"><DetailField label="Category">{expense.category?.replaceAll('_', ' ')}</DetailField><DetailField label="Amount">{amount(expense.amount)}</DetailField><DetailField label="Expense date">{date(expense.expenseDate)}</DetailField><DetailField label="Vendor">{expense.vendor}</DetailField><DetailField label="Payment method">{expense.paymentMethod?.replaceAll('_', ' ')}</DetailField><DetailField label="Receipt number">{expense.receiptNumber}</DetailField><DetailField label="Description" className="sm:col-span-2 lg:col-span-3">{expense.description}</DetailField></dl>
      <div className="border-t border-line px-5 py-5 sm:px-7"><h3 className="mb-3 text-sm font-semibold text-ink">Bill image</h3>{expense.billImage?.secureUrl ? <a href={expense.billImage.secureUrl} target="_blank" rel="noreferrer" className="inline-flex max-w-full flex-wrap items-start gap-3 rounded-xl border border-line bg-slate-50 p-3 hover:border-brand-500"><img src={expense.billImage.secureUrl} alt="Submitted expense bill" className="size-36 rounded-lg border border-line bg-white object-cover"/><span className="pt-1 text-xs font-semibold text-brand-700">Open image in a new tab</span></a> : <EmptyState title="No bill image attached" description="The employee did not include a bill image with this expense." icon="receipt"/>}</div>
      {isPending && <div className="flex flex-col-reverse gap-3 border-t border-line px-5 py-4 sm:flex-row sm:justify-end sm:px-7"><Button variant="danger" onClick={() => { setComment(''); setCommentError(''); setRejectError(''); setRejectOpen(true); }}>Reject Expense</Button><Button onClick={() => setApproveOpen(true)}>Approve Expense</Button></div>}
    </Card>

    <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Available Review Record</h2><p className="mt-1 text-xs text-muted">The system retains only the current decision record for an expense.</p></div>
      <ResourceFeedback resource={history} retry={history.refetch} title="review record"/>
      {!history.isLoading && !history.error && <div className="p-5 sm:p-6"><div className="mb-5 rounded-xl bg-slate-50 p-4"><p className="text-xs font-medium text-muted">Submission</p><p className="mt-1 text-sm font-semibold text-ink">{expense.title}</p><p className="mt-1 text-xs text-muted">{expense.employee?.fullName} · {date(expense.submittedAt)}</p><p className="mt-2"><ExpenseStatusBadge status={history.data?.status || expense.status}/></p></div>{reviewEvent ? <div className="rounded-xl border border-line p-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold text-ink">Decision: {reviewEvent.action}</p><ExpenseStatusBadge status={reviewEvent.action}/></div><p className="mt-2 text-xs text-muted">Reviewed {date(reviewEvent.reviewedAt)}</p>{reviewEvent.reviewedBy && <div className="mt-3 text-xs leading-5 text-slate-600"><p className="font-semibold text-slate-700">{reviewEvent.reviewedBy.fullName}</p><p>{[reviewEvent.reviewedBy.employeeId, reviewEvent.reviewedBy.department, reviewEvent.reviewedBy.designation].filter(Boolean).join(' · ')}</p></div>}{reviewEvent.action === 'REJECTED' && <div className="mt-4 rounded-lg bg-rose-50 p-3"><p className="text-xs font-semibold text-rose-800">Rejection comment</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-rose-900">{reviewEvent.managerComment || 'No comment provided.'}</p></div>}</div> : <EmptyState title="No review decision recorded" description={history.data?.status === 'PENDING' ? 'This expense is still waiting for a decision.' : 'No review event is available for this expense.'} icon="clock"/>}</div>}
    </Card>

    <ConfirmDialog open={approveOpen} title="Approve this expense?" description={`Confirm approval of “${expense.title}” for ${amount(expense.amount)}.`} confirmLabel="Confirm approval" onCancel={() => !isApproving && setApproveOpen(false)} onConfirm={handleApprove} isLoading={isApproving} danger={false}/>
    <Modal open={rejectOpen} onClose={() => !isRejecting && setRejectOpen(false)} title="Confirm expense rejection" description={`Reject “${expense.title}”. A reason is required and will be visible to the employee.`} size="md"><form noValidate onSubmit={handleReject} className="space-y-4">{rejectError && <Alert tone="danger" title="Rejection was not completed">{rejectError}</Alert>}<Textarea name="managerComment" label="Reason for rejection" required maxLength={1000} value={comment} onChange={(event) => { setComment(event.target.value); setCommentError(''); }} error={commentError} hint="Enter 1–1000 characters. Whitespace around the comment will be trimmed."/><p className="text-right text-xs text-muted">{comment.length}/1000</p><div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" disabled={isRejecting} onClick={() => setRejectOpen(false)}>Cancel</Button><Button type="submit" variant="danger" disabled={isRejecting} aria-busy={isRejecting}>{isRejecting ? 'Rejecting…' : 'Reject Expense'}</Button></div></form></Modal>
  </div>;
}
