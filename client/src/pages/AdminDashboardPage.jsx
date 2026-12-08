import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useApiResource } from '../hooks/useApiResource.js';
import { getEmployees } from '../services/employeeService.js';
import { getExpenseSummary, getExpenseCategoryAnalytics, getMonthlyExpenseAnalytics } from '../services/analyticsService.js';
import { getExpenseReports } from '../services/reportService.js';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Icon } from '../components/ui/Icon.jsx';

const noParams = {};
const employeeParams = { page: 1, limit: 1, role: 'USER' };
const recentParams = { page: 1, limit: 6 };
const statusMetrics = [
  { label: 'Pending Expenses', count: 'pendingExpenseCount', tone: 'text-amber-700', bar: 'bg-amber-400' },
  { label: 'Approved Expenses', count: 'approvedExpenseCount', tone: 'text-emerald-700', bar: 'bg-emerald-500' },
  { label: 'Rejected Expenses', count: 'rejectedExpenseCount', tone: 'text-rose-700', bar: 'bg-rose-500' }
];
const quickLinks = [
  { label: 'Employee Management', description: 'Manage employee accounts and access', to: '/admin/employees', icon: 'users' },
  { label: 'Expense Reports', description: 'Review filtered expense records and totals', to: '/admin/reports', icon: 'chart' },
  { label: 'Employee Reports', description: 'Compare employee expense totals', to: '/admin/reports/employees', icon: 'users' },
  { label: 'Department Reports', description: 'Review department spending breakdowns', to: '/admin/reports/departments', icon: 'chart' },
  { label: 'Financial Summary', description: 'View organization-wide financial totals', to: '/admin/reports/financial-summary', icon: 'wallet' },
  { label: 'Settings', description: 'View organization settings', to: '/admin/settings', icon: 'settings' }
];

function useResource(loader, params) {
  const stableLoader = useCallback(loader, []);
  return useApiResource(stableLoader, params);
}

function SectionState({ error, isLoading, onRetry, children, empty }) {
  if (isLoading) return <div className="space-y-3 p-6" aria-label="Loading dashboard section"><div className="h-4 w-2/5 animate-pulse rounded bg-slate-100"/><div className="h-24 animate-pulse rounded-xl bg-slate-100"/></div>;
  if (error) return <div className="p-6"><p className="text-sm font-medium text-danger">{error.message || 'Unable to load this section.'}</p><button type="button" onClick={onRetry} className="mt-3 text-sm font-semibold text-brand-700 hover:underline">Try again</button></div>;
  if (empty) return <EmptyState title="No expense data yet" description="Expense analytics will appear here when company expenses are available." icon="chart"/>;
  return children;
}

function MetricCard({ label, value, detail, icon, accent = 'text-brand-700', loading, error, onRetry }) {
  return <Card className="p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium text-muted">{label}</p>{loading ? <div className="mt-3 h-8 w-24 animate-pulse rounded bg-slate-100"/> : error ? <><p className="mt-2 text-sm text-danger">Unavailable</p><button type="button" onClick={onRetry} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">Try again</button></> : <p className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">{value}</p>}{detail && !loading && !error && <p className="mt-1 text-xs text-muted">{detail}</p>}</div><span className={`grid size-11 shrink-0 place-items-center rounded-xl bg-slate-50 ${accent}`}><Icon name={icon} size={20}/></span></div></Card>;
}

function money(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value || 0);
}

function ExpenseBars({ months }) {
  const max = Math.max(...months.map((month) => month.totalExpenseAmount || 0), 1);
  return <div className="flex h-48 items-end gap-1.5 sm:gap-3" role="img" aria-label="Monthly total expense amount bar chart">
    {months.map((month) => <div key={`${month.year}-${month.month}`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
      <span className="sr-only">{month.monthName}: {money(month.totalExpenseAmount)}</span>
      <div title={`${month.monthName}: ${money(month.totalExpenseAmount)}`} className="w-full max-w-9 rounded-t-md bg-brand-600 transition-colors group-hover:bg-accent-600" style={{ height: `${Math.max((month.totalExpenseAmount / max) * 100, month.totalExpenseAmount ? 5 : 1)}%` }}/>
      <span className="text-[10px] text-muted">{month.monthName?.slice(0, 3)}</span>
    </div>)}
  </div>;
}

function CategoryBars({ categories }) {
  const active = categories.filter((item) => item.totalAmount > 0);
  const max = Math.max(...active.map((item) => item.totalAmount), 1);
  if (!active.length) return <p className="py-10 text-center text-sm text-muted">No category expenses to display.</p>;
  return <div className="space-y-4">{active.map((item) => <div key={item.category}>
    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="truncate font-medium text-slate-700">{item.category.replaceAll('_', ' ')}</span><span className="shrink-0 text-muted">{money(item.totalAmount)} · {item.percentageOfTotal}%</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-accent-600" style={{ width: `${Math.max((item.totalAmount / max) * 100, 2)}%` }}/></div>
  </div>)}</div>;
}

export function AdminDashboardPage() {
  const employees = useResource(getEmployees, employeeParams);
  const summary = useResource(getExpenseSummary, noParams);
  const categories = useResource(getExpenseCategoryAnalytics, noParams);
  const monthly = useResource(getMonthlyExpenseAnalytics, noParams);
  const recent = useResource(getExpenseReports, recentParams);
  const summaryData = summary.data;
  const today = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full' }).format(new Date());

  return <div className="space-y-8 sm:space-y-9">
    <PageHeader eyebrow="Company overview" title="Admin Dashboard" description="Overview of company expenses and employee activity." action={<span className="text-sm font-medium text-muted">{today}</span>}/>

    <section aria-label="Company summary" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-3">
      <MetricCard label="Total Employees" value={employees.data?.pagination?.totalItems?.toLocaleString('en-IN') ?? '—'} icon="users" accent="text-accent-700" loading={employees.isLoading} error={employees.error} onRetry={employees.refetch}/>
      <MetricCard label="Total Expenses" value={summaryData?.totalExpenseCount?.toLocaleString('en-IN') ?? '—'} icon="receipt" loading={summary.isLoading} error={summary.error} onRetry={summary.refetch}/>
      <MetricCard label="Total Expense Amount" value={summaryData ? money(summaryData.totalExpenseAmount) : '—'} detail="All recorded company expenses" icon="wallet" accent="text-accent-700" loading={summary.isLoading} error={summary.error} onRetry={summary.refetch}/>
      {statusMetrics.map((metric) => <MetricCard key={metric.count} label={metric.label} value={summaryData?.[metric.count]?.toLocaleString('en-IN') ?? '—'} icon={metric.count === 'pendingExpenseCount' ? 'clock' : 'check'} accent={metric.tone} loading={summary.isLoading} error={summary.error} onRetry={summary.refetch}/>) }
    </section>

    <section aria-label="Expense analytics" className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Monthly Expense Trend</h2><p className="mt-1 text-xs text-muted">Company expense amount by month · {monthly.data?.year || new Date().getFullYear()}</p></div><SectionState {...monthly} onRetry={monthly.refetch} empty={monthly.data?.months?.every((item) => !item.totalExpenseAmount)}>{monthly.data?.months?.length ? <div className="px-4 py-5 sm:px-6"><ExpenseBars months={monthly.data.months}/></div> : <EmptyState title="No monthly data available" icon="chart"/>}</SectionState></Card>
      <Card><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Category Distribution</h2><p className="mt-1 text-xs text-muted">Expense amount by category</p></div><SectionState {...categories} onRetry={categories.refetch} empty={categories.data?.categories?.every((item) => !item.totalAmount)}>{categories.data?.categories ? <div className="space-y-4 px-5 py-5 sm:px-6"><CategoryBars categories={categories.data.categories}/></div> : <EmptyState title="No category data available" icon="chart"/>}</SectionState></Card>
      <Card className="xl:col-span-2"><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Expense Status Distribution</h2><p className="mt-1 text-xs text-muted">Count of expenses by review status</p></div><SectionState {...summary} onRetry={summary.refetch} empty={!summary.isLoading && !summary.error && !summary.data?.totalExpenseCount}>{summaryData ? <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-3 sm:px-6">{statusMetrics.map((metric) => { const value = summaryData[metric.count] || 0; const percent = summaryData.totalExpenseCount ? (value / summaryData.totalExpenseCount) * 100 : 0; return <div key={metric.count}><div className="mb-2 flex items-center justify-between text-sm"><span className="font-medium text-slate-700">{metric.label.replace(' Expenses', '')}</span><span className={`font-semibold ${metric.tone}`}>{value.toLocaleString('en-IN')}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${metric.bar}`} style={{ width: `${percent}%` }}/></div><p className="mt-1.5 text-right text-xs text-muted">{percent.toFixed(1)}%</p></div>; })}</div> : <EmptyState title="No status data available" icon="chart"/>}</SectionState></Card>
    </section>

    <Card><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6"><div><h2 className="font-semibold text-ink">Recent Expenses</h2><p className="mt-1 text-xs text-muted">Latest company expense submissions</p></div><Link to="/admin/reports" className="text-sm font-semibold text-brand-700 hover:text-accent-700">View reports <span aria-hidden="true">→</span></Link></div>
      <SectionState {...recent} onRetry={recent.refetch} empty={recent.data?.expenses?.length === 0}>{recent.data?.expenses?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 sm:px-6">Employee</th><th className="px-4 py-3">Expense Title</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Date</th><th className="px-5 py-3 sm:px-6">Status</th></tr></thead><tbody className="divide-y divide-line">{recent.data.expenses.map((expense) => <tr key={expense.expenseId} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-medium text-ink sm:px-6">{expense.employee?.fullName || 'Employee'}</td><td className="max-w-56 truncate px-4 py-4 text-slate-700">{expense.title}</td><td className="px-4 py-4 text-slate-600">{expense.category?.replaceAll('_', ' ')}</td><td className="whitespace-nowrap px-4 py-4 font-medium text-ink">{money(expense.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{expense.expenseDate ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(expense.expenseDate)) : '—'}</td><td className="px-5 py-4 sm:px-6"><ExpenseStatusBadge status={expense.status}/></td></tr>)}</tbody></table></div> : <EmptyState title="No recent expenses" description="Company expenses will appear here after employees submit them." icon="receipt"/>}</SectionState>
    </Card>

    <section aria-label="AI management"><div className="mb-4"><h2 className="text-base font-semibold text-ink">AI Management</h2><p className="mt-1 text-sm text-muted">Open advisory summaries for organization-wide reporting.</p></div><div className="grid grid-cols-1 gap-4 md:grid-cols-2">{[{ label: 'Organization Expense Insights', description: 'Review aggregate organization spending patterns and advisory cost-saving ideas.', to: '/employee/ai-expense-insights', icon: 'chart' }, { label: 'Manager AI Summary', description: 'Generate an advisory report for a selected reporting period.', to: '/admin/ai-summary', icon: 'wallet' }].map((link) => <Link key={link.to} to={link.to} className="group flex items-center gap-4 rounded-panel border border-line bg-white p-5 shadow-panel transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={link.icon}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{link.label}</span><span className="mt-1 block text-xs leading-5 text-muted">{link.description}</span></span><Icon name="chevron" size={17} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700"/></Link>)}</div></section>

    <section aria-label="Quick navigation"><div className="mb-4"><h2 className="text-base font-semibold text-ink">Quick Navigation</h2><p className="mt-1 text-sm text-muted">Go to an administration workspace</p></div><div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{quickLinks.map((link) => <Link key={link.to} to={link.to} className="group flex items-center gap-4 rounded-panel border border-line bg-white p-5 shadow-panel transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={link.icon}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{link.label}</span><span className="mt-1 block text-xs leading-5 text-muted">{link.description}</span></span><Icon name="chevron" size={17} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700"/></Link>)}</div></section>
  </div>;
}
