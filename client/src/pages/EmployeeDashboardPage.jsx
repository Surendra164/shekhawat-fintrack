import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useApiResource } from '../hooks/useApiResource.js';
import { getExpenses } from '../services/expenseService.js';
import { getMyReviewStatus } from '../services/approvalService.js';
import { getExpenseSummary } from '../services/analyticsService.js';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Icon } from '../components/ui/Icon.jsx';

const summaryParams = {};
const expenseParams = { page: 1, limit: 5, sortBy: 'createdAt', sortOrder: 'desc' };
const reviewParams = { page: 1, limit: 5 };
const statuses = [
  { label: 'Pending', count: 'pendingExpenseCount', color: 'bg-amber-400', text: 'text-amber-700' },
  { label: 'Approved', count: 'approvedExpenseCount', color: 'bg-emerald-500', text: 'text-emerald-700' },
  { label: 'Rejected', count: 'rejectedExpenseCount', color: 'bg-rose-500', text: 'text-rose-700' }
];

function useResource(loader, params) {
  return useApiResource(useCallback(loader, []), params);
}

function formatAmount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

function LoadingRows() {
  return <div className="space-y-3 p-6" role="status" aria-label="Loading dashboard section"><div className="h-4 w-2/5 animate-pulse rounded bg-slate-100"/><div className="h-20 animate-pulse rounded-xl bg-slate-100"/></div>;
}

function ResourceState({ resource, retry, emptyTitle, emptyDescription, children }) {
  if (resource.isLoading) return <LoadingRows/>;
  if (resource.error) return <div className="p-6"><p className="text-sm font-medium text-danger">{resource.error.message || 'Unable to load this section.'}</p><button type="button" onClick={retry} className="mt-3 text-sm font-semibold text-brand-700 hover:underline">Try again</button></div>;
  if (emptyTitle) return <EmptyState title={emptyTitle} description={emptyDescription} icon="receipt"/>;
  return children;
}

function MetricCard({ title, value, icon, tone, resource, retry }) {
  return <Card className="p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium text-muted">{title}</p>{resource.isLoading ? <div className="mt-3 h-8 w-24 animate-pulse rounded bg-slate-100"/> : resource.error ? <><p className="mt-2 text-sm text-danger">Unavailable</p><button type="button" onClick={retry} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">Try again</button></> : <p className="mt-2 text-2xl font-bold tracking-tight text-ink">{value}</p>}</div><span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-slate-50 ${tone}`}><Icon name={icon}/></span></div></Card>;
}

function ExpenseRows({ expenses, showComment = false }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Expense Title</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Expense Date</th><th className="px-4 py-3">Status</th>{showComment && <th className="px-5 py-3 sm:px-6">Manager Comment</th>}</tr></thead><tbody className="divide-y divide-line">{expenses.map((expense) => <tr key={expense.id || expense.expenseId} className="align-top hover:bg-slate-50/70"><td className="max-w-64 truncate px-5 py-4 font-medium text-ink sm:px-6">{expense.title}</td><td className="px-4 py-4 text-slate-600">{expense.category?.replaceAll('_', ' ') || '—'}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{formatAmount(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{formatDate(expense.expenseDate)}</td><td className="px-4 py-4"><ExpenseStatusBadge status={expense.status}/></td>{showComment && <td className="max-w-64 px-5 py-4 text-xs leading-5 text-muted sm:px-6">{expense.status === 'PENDING' ? <span className="italic">Awaiting review</span> : expense.status === 'REJECTED' ? (expense.managerComment || 'No comment provided') : (expense.reviewedAt ? `Reviewed ${formatDate(expense.reviewedAt)}` : 'Reviewed')}</td>}</tr>)}</tbody></table></div>;
}

export function EmployeeDashboardPage() {
  // USER endpoints scope records to the authenticated JWT identity; no employee ID is sent by this page.
  const summary = useResource(getExpenseSummary, summaryParams);
  const expenses = useResource(getExpenses, expenseParams);
  const reviewActivity = useResource(getMyReviewStatus, reviewParams);
  const data = summary.data;
  const hasExpenses = Boolean(data?.totalExpenseCount);

  return <div className="space-y-8 sm:space-y-9">
    <PageHeader eyebrow="My workspace" title="My Dashboard" description="Track your expenses and reimbursement review status."/>

    <section aria-label="My expense summary" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-3">
      <MetricCard title="Total Expenses" value={data?.totalExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="receipt" tone="text-brand-700" resource={summary} retry={summary.refetch}/>
      <MetricCard title="Total Expense Amount" value={data ? formatAmount(data.totalExpenseAmount) : '—'} icon="wallet" tone="text-accent-700" resource={summary} retry={summary.refetch}/>
      {statuses.map((status) => <MetricCard key={status.count} title={`${status.label} Expenses`} value={data?.[status.count]?.toLocaleString('en-IN') ?? '—'} icon={status.count === 'pendingExpenseCount' ? 'clock' : 'check'} tone={status.text} resource={summary} retry={summary.refetch}/>)}
    </section>

    <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Expense Status Overview</h2><p className="mt-1 text-xs text-muted">Your expenses by current review status</p></div>
      <ResourceState resource={summary} retry={summary.refetch} emptyTitle={!summary.isLoading && !summary.error && !hasExpenses ? 'No expenses to track yet' : null} emptyDescription="Submitted expenses and their review progress will appear here.">{data ? <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-3 sm:px-6">{statuses.map((status) => { const count = data[status.count] || 0; const percent = data.totalExpenseCount ? (count / data.totalExpenseCount) * 100 : 0; return <div key={status.count}><div className="mb-2 flex justify-between text-sm"><span className="font-medium text-slate-700">{status.label}</span><span className={`font-semibold ${status.text}`}>{count.toLocaleString('en-IN')}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${status.color}`} style={{ width: `${percent}%` }}/></div><p className="mt-1.5 text-right text-xs text-muted">{percent.toFixed(1)}%</p></div>; })}</div> : null}</ResourceState>
    </Card>

    <Card><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6"><div><h2 className="font-semibold text-ink">Recent Expenses</h2><p className="mt-1 text-xs text-muted">Your latest expense submissions</p></div><Link to="/employee/expenses" className="text-sm font-semibold text-brand-700 hover:text-accent-700">View My Expenses →</Link></div>
      <ResourceState resource={expenses} retry={expenses.refetch} emptyTitle={expenses.data?.expenses?.length === 0 ? 'No expenses submitted' : null} emptyDescription="Your submitted expenses will appear here.">{expenses.data?.expenses?.length ? <ExpenseRows expenses={expenses.data.expenses}/> : null}</ResourceState>
      {expenses.data?.pagination && <div className="border-t border-line px-5 py-3 text-xs text-muted sm:px-6">Showing {expenses.data.expenses.length} of {expenses.data.pagination.totalItems} expenses</div>}
    </Card>

    <Card><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6"><div><h2 className="font-semibold text-ink">Recent Review Activity</h2><p className="mt-1 text-xs text-muted">Latest status updates on your expenses</p></div><Link to="/employee/review-status" className="text-sm font-semibold text-brand-700 hover:text-accent-700">View Expense Status →</Link></div>
      <ResourceState resource={reviewActivity} retry={reviewActivity.refetch} emptyTitle={reviewActivity.data?.expenses?.length === 0 ? 'No review activity yet' : null} emptyDescription="Review status will appear after you submit an expense.">{reviewActivity.data?.expenses?.length ? <ExpenseRows expenses={reviewActivity.data.expenses} showComment/> : null}</ResourceState>
      {reviewActivity.data?.pagination && <div className="border-t border-line px-5 py-3 text-xs text-muted sm:px-6">Showing {reviewActivity.data.expenses.length} of {reviewActivity.data.pagination.totalItems} expense statuses</div>}
    </Card>

    <section aria-label="Quick actions"><div className="mb-4"><h2 className="text-base font-semibold text-ink">Quick Actions</h2><p className="mt-1 text-sm text-muted">Shortcuts to your expense workspace</p></div><div className="grid grid-cols-1 gap-4 md:grid-cols-3">{[
      { title: 'Submit New Expense', description: 'Start a new expense submission', to: '/employee/expenses/new', icon: 'plus' },
      { title: 'View My Expenses', description: 'Browse your submitted expenses', to: '/employee/expenses', icon: 'receipt' },
      { title: 'View Expense Status', description: 'Check review progress and comments', to: '/employee/review-status', icon: 'clock' }
    ].map((action) => <Link key={action.to} to={action.to} className="group flex items-center gap-4 rounded-panel border border-line bg-white p-5 shadow-panel transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={action.icon}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{action.title}</span><span className="mt-1 block text-xs leading-5 text-muted">{action.description}</span></span><Icon name="chevron" size={17} className="shrink-0 text-slate-400 group-hover:text-brand-700"/></Link>)}</div></section>

    <section aria-label="AI tools"><div className="mb-4"><h2 className="text-base font-semibold text-ink">AI Tools</h2><p className="mt-1 text-sm text-muted">Optional planning and advisory tools for your expenses. They never create expense records.</p></div><div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {[{ title: 'AI Expense Estimator', description: 'Create an approximate hotel and travel budget before a trip.', to: '/employee/ai-expense-estimator', icon: 'chart' }, { title: 'AI Expense Insights', description: 'Review advisory patterns from your existing expense history.', to: '/employee/ai-expense-insights', icon: 'wallet' }].map((tool) => <Link key={tool.to} to={tool.to} className="group flex items-center gap-4 rounded-panel border border-line bg-white p-5 shadow-panel transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={tool.icon}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{tool.title}</span><span className="mt-1 block text-xs leading-5 text-muted">{tool.description}</span></span><Icon name="chevron" size={17} className="shrink-0 text-slate-400 group-hover:text-brand-700"/></Link>)}
    </div></section>
  </div>;
}
