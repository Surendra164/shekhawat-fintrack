import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useApiResource } from '../hooks/useApiResource.js';
import { getPendingExpenses } from '../services/approvalService.js';
import { getExpenseSummary, getExpenseCategoryAnalytics, getMonthlyExpenseAnalytics } from '../services/analyticsService.js';
import { getExpenseReports } from '../services/reportService.js';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Icon } from '../components/ui/Icon.jsx';

const noParams = {};
const pendingParams = { page: 1, limit: 6 };
const recentParams = { page: 1, limit: 6 };
const statusMetrics = [
  { label: 'Pending', count: 'pendingExpenseCount', color: 'bg-amber-400', text: 'text-amber-700' },
  { label: 'Approved', count: 'approvedExpenseCount', color: 'bg-emerald-500', text: 'text-emerald-700' },
  { label: 'Rejected', count: 'rejectedExpenseCount', color: 'bg-rose-500', text: 'text-rose-700' }
];

function useResource(loader, params) {
  return useApiResource(useCallback(loader, []), params);
}

function amount(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function PanelState({ resource, retry, emptyMessage, children }) {
  if (resource.isLoading) return <div className="space-y-3 p-6" role="status" aria-label="Loading dashboard section"><div className="h-4 w-2/5 animate-pulse rounded bg-slate-100"/><div className="h-24 animate-pulse rounded-xl bg-slate-100"/></div>;
  if (resource.error) return <div className="p-6"><p className="text-sm font-medium text-danger">{resource.error.message || 'Unable to load this section.'}</p><button type="button" onClick={retry} className="mt-3 text-sm font-semibold text-brand-700 hover:underline">Try again</button></div>;
  if (emptyMessage) return <EmptyState title={emptyMessage} description="Expense data will appear here when it is available." icon="receipt"/>;
  return children;
}

function MetricCard({ title, value, icon, tone, loading, error, retry }) {
  return <Card className="p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-muted">{title}</p>{loading ? <div className="mt-3 h-8 w-24 animate-pulse rounded bg-slate-100"/> : error ? <><p className="mt-2 text-sm text-danger">Unavailable</p><button type="button" onClick={retry} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">Try again</button></> : <p className="mt-2 text-2xl font-bold tracking-tight text-ink">{value}</p>}</div><span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-slate-50 ${tone}`}><Icon name={icon}/></span></div></Card>;
}

function MonthlyBars({ months }) {
  const max = Math.max(...months.map((item) => item.totalExpenseAmount || 0), 1);
  return <div className="flex h-48 items-end gap-1.5 sm:gap-3" role="img" aria-label="Monthly company expense amount bar chart">{months.map((item) => <div key={`${item.year}-${item.month}`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><span className="sr-only">{item.monthName}: {amount(item.totalExpenseAmount)}</span><div title={`${item.monthName}: ${amount(item.totalExpenseAmount)}`} className="w-full max-w-9 rounded-t-md bg-brand-600 group-hover:bg-accent-600" style={{ height: `${Math.max((item.totalExpenseAmount / max) * 100, item.totalExpenseAmount ? 5 : 1)}%` }}/><span className="text-[10px] text-muted">{item.monthName?.slice(0, 3)}</span></div>)}</div>;
}

function CategoryBars({ categories }) {
  const active = categories.filter((item) => item.totalAmount > 0);
  if (!active.length) return <p className="py-8 text-center text-sm text-muted">No category expenses to display.</p>;
  const max = Math.max(...active.map((item) => item.totalAmount));
  return <div className="space-y-4">{active.map((item) => <div key={item.category}><div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="truncate font-medium text-slate-700">{item.category.replaceAll('_', ' ')}</span><span className="shrink-0 text-muted">{amount(item.totalAmount)} · {item.percentageOfTotal}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-accent-600" style={{ width: `${Math.max((item.totalAmount / max) * 100, 2)}%` }}/></div></div>)}</div>;
}

function ExpenseTable({ expenses }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Employee</th><th className="px-4 py-3">Expense Title</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Expense Date</th><th className="px-5 py-3 sm:px-6">Status</th></tr></thead><tbody className="divide-y divide-line">{expenses.map((expense) => <tr key={expense.expenseId} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-medium text-ink sm:px-6">{expense.employee?.fullName || 'Employee'}</td><td className="max-w-56 truncate px-4 py-4 text-slate-700">{expense.title}</td><td className="px-4 py-4 text-slate-600">{expense.category?.replaceAll('_', ' ')}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{amount(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{expense.expenseDate ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(expense.expenseDate)) : '—'}</td><td className="px-5 py-4 sm:px-6"><ExpenseStatusBadge status={expense.status}/></td></tr>)}</tbody></table></div>;
}

export function ManagerDashboardPage() {
  const summary = useResource(getExpenseSummary, noParams);
  const categories = useResource(getExpenseCategoryAnalytics, noParams);
  const monthly = useResource(getMonthlyExpenseAnalytics, noParams);
  const pending = useResource(getPendingExpenses, pendingParams);
  const recent = useResource(getExpenseReports, recentParams);
  const data = summary.data;
  const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full' }).format(new Date());

  return <div className="space-y-8 sm:space-y-9">
    <PageHeader eyebrow="Company overview" title="Manager Dashboard" description="Monitor company expenses and manage pending reviews." action={<span className="text-sm font-medium text-muted">{date}</span>}/>

    <section aria-label="Company expense summary" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-3">
      <MetricCard title="Pending Expenses" value={data?.pendingExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="clock" tone="text-amber-700" loading={summary.isLoading} error={summary.error} retry={summary.refetch}/>
      <MetricCard title="Total Pending Amount" value={data ? amount(data.pendingExpenseAmount) : '—'} icon="wallet" tone="text-amber-700" loading={summary.isLoading} error={summary.error} retry={summary.refetch}/>
      <MetricCard title="Approved Expenses" value={data?.approvedExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="check" tone="text-emerald-700" loading={summary.isLoading} error={summary.error} retry={summary.refetch}/>
      <MetricCard title="Rejected Expenses" value={data?.rejectedExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="receipt" tone="text-rose-700" loading={summary.isLoading} error={summary.error} retry={summary.refetch}/>
      <MetricCard title="Total Company Expenses" value={data?.totalExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="chart" tone="text-brand-700" loading={summary.isLoading} error={summary.error} retry={summary.refetch}/>
    </section>

    <Card><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6"><div><h2 className="font-semibold text-ink">Pending Approvals</h2><p className="mt-1 text-xs text-muted">Expenses waiting for your review</p></div><Link to="/manager/review-queue" className="inline-flex items-center gap-2 rounded-xl bg-brand-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-800">Open Review Queue <Icon name="chevron" size={15}/></Link></div>
      <PanelState resource={pending} retry={pending.refetch} emptyMessage={pending.data?.expenses?.length === 0 ? 'No pending approvals' : null}>{pending.data?.expenses?.length ? <><ExpenseTable expenses={pending.data.expenses}/><div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-xs text-muted sm:px-6"><span>{pending.data.pagination?.totalItems ?? pending.data.expenses.length} pending expense(s)</span><Link to="/manager/review-queue" className="font-semibold text-brand-700 hover:text-accent-700">Review pending expenses →</Link></div></> : <EmptyState title="No pending approvals" description="New expenses awaiting review will appear here." icon="check"/>}</PanelState>
    </Card>

    <section aria-label="Expense analytics" className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Monthly Expense Trend</h2><p className="mt-1 text-xs text-muted">Company expense amount by month · {monthly.data?.year || new Date().getFullYear()}</p></div><PanelState resource={monthly} retry={monthly.refetch} emptyMessage={monthly.data?.months?.every((item) => !item.totalExpenseAmount) ? 'No monthly expense data' : null}>{monthly.data?.months?.length ? <div className="px-4 py-5 sm:px-6"><MonthlyBars months={monthly.data.months}/></div> : <EmptyState title="No monthly data available" icon="chart"/>}</PanelState></Card>
      <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Category Distribution</h2><p className="mt-1 text-xs text-muted">Company expense amount by category</p></div><PanelState resource={categories} retry={categories.refetch} emptyMessage={categories.data?.categories?.every((item) => !item.totalAmount) ? 'No category expense data' : null}>{categories.data?.categories ? <div className="px-5 py-5 sm:px-6"><CategoryBars categories={categories.data.categories}/></div> : <EmptyState title="No category data available" icon="chart"/>}</PanelState></Card>
      <Card className="xl:col-span-2"><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Expense Status Distribution</h2><p className="mt-1 text-xs text-muted">Company expense count by review status</p></div><PanelState resource={summary} retry={summary.refetch} emptyMessage={!summary.isLoading && !summary.error && !data?.totalExpenseCount ? 'No expense status data' : null}>{data ? <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-3 sm:px-6">{statusMetrics.map((metric) => { const count = data[metric.count] || 0; const percent = data.totalExpenseCount ? (count / data.totalExpenseCount) * 100 : 0; return <div key={metric.count}><div className="mb-2 flex justify-between text-sm"><span className="font-medium text-slate-700">{metric.label}</span><span className={`font-semibold ${metric.text}`}>{count.toLocaleString('en-IN')}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${metric.color}`} style={{ width: `${percent}%` }}/></div><p className="mt-1.5 text-right text-xs text-muted">{percent.toFixed(1)}%</p></div>; })}</div> : null}</PanelState></Card>
    </section>

    <Card><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6"><div><h2 className="font-semibold text-ink">Recent Expense Activity</h2><p className="mt-1 text-xs text-muted">Latest company expense submissions</p></div><Link to="/manager/reports" className="text-sm font-semibold text-brand-700 hover:text-accent-700">View reports →</Link></div><PanelState resource={recent} retry={recent.refetch} emptyMessage={recent.data?.expenses?.length === 0 ? 'No recent expenses' : null}>{recent.data?.expenses?.length ? <ExpenseTable expenses={recent.data.expenses}/> : <EmptyState title="No recent expenses" description="Company expense activity will appear here." icon="receipt"/>}</PanelState></Card>

    <section aria-label="AI management and quick navigation"><div className="mb-4"><h2 className="text-base font-semibold text-ink">AI Management &amp; Quick Navigation</h2><p className="mt-1 text-sm text-muted">Open advisory AI tools, approval queue or company reports.</p></div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{[{ label: 'AI Expense Insights', description: 'Review advisory observations from company expense history', to: '/employee/ai-expense-insights', icon: 'chart' }, { label: 'Manager AI Summary', description: 'Choose a reporting period and generate a management summary', to: '/manager/ai-summary', icon: 'wallet' }, { label: 'Pending Approvals', description: 'Open the existing expense review queue', to: '/manager/review-queue', icon: 'clock' }, { label: 'Expense Reports', description: 'Explore expense records and filtered totals', to: '/manager/reports', icon: 'chart' }, { label: 'Employee Reports', description: 'Compare employee expense totals', to: '/manager/reports/employees', icon: 'users' }, { label: 'Department Reports', description: 'Review department spending breakdowns', to: '/manager/reports/departments', icon: 'chart' }, { label: 'Period Reports', description: 'View monthly and yearly totals', to: '/manager/reports/periods', icon: 'chart' }, { label: 'Financial Summary', description: 'View company-wide filtered totals', to: '/manager/reports/financial-summary', icon: 'wallet' }].map((item) => <Link key={item.to} to={item.to} className="group flex items-center gap-4 rounded-panel border border-line bg-white p-5 shadow-panel transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={item.icon}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{item.label}</span><span className="mt-1 block text-xs leading-5 text-muted">{item.description}</span></span><Icon name="chevron" size={17} className="text-slate-400 group-hover:text-brand-700"/></Link>)}</div></section>
  </div>;
}
