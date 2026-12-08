import { useCallback, useMemo, useState } from 'react';
import { useApiResource } from '../hooks/useApiResource.js';
import {
  getExpenseCategoryAnalytics,
  getExpenseSummary,
  getMonthlyExpenseAnalytics
} from '../services/analyticsService.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Input.jsx';
import { formatAmount, PeriodBars, SummaryMetric } from '../features/reports/ReportComponents.jsx';

const periodOptions = [
  { value: 'current-month', label: 'Current month' },
  { value: 'previous-month', label: 'Previous month' },
  { value: 'last-3-months', label: 'Last 3 months' },
  { value: 'last-6-months', label: 'Last 6 months' },
  { value: 'current-financial-year', label: 'Current financial year to date (Apr–Mar)' }
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getPeriodRange(period, now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const today = new Date(Date.UTC(year, month, now.getUTCDate()));
  let start;

  if (period === 'previous-month') start = new Date(Date.UTC(year, month - 1, 1));
  else if (period === 'last-3-months') start = new Date(Date.UTC(year, month - 2, 1));
  else if (period === 'last-6-months') start = new Date(Date.UTC(year, month - 5, 1));
  else if (period === 'current-financial-year') start = new Date(Date.UTC(month >= 3 ? year : year - 1, 3, 1));
  else start = new Date(Date.UTC(year, month, 1));

  const end = period === 'previous-month'
    ? new Date(Date.UTC(year, month, 0))
    : today;
  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();
  return {
    startDate: isoDate(start),
    endDate: isoDate(end),
    startYear,
    endYear,
    startMonthIndex: startYear * 12 + start.getUTCMonth(),
    endMonthIndex: endYear * 12 + end.getUTCMonth()
  };
}

async function loadEmployeeAnalytics(params) {
  const dateRange = { startDate: params.startDate, endDate: params.endDate };
  const years = Array.from(
    { length: params.endYear - params.startYear + 1 },
    (_value, index) => params.startYear + index
  );
  const [summary, categoryAnalytics, yearlyResults] = await Promise.all([
    getExpenseSummary(dateRange),
    getExpenseCategoryAnalytics(dateRange),
    Promise.all(years.map((year) => getMonthlyExpenseAnalytics({ year })))
  ]);
  const months = yearlyResults.flatMap((result) => result.months).filter((item) => {
    const monthIndex = item.year * 12 + item.month - 1;
    return monthIndex >= params.startMonthIndex && monthIndex <= params.endMonthIndex;
  });
  return { summary, categoryAnalytics, months };
}

function CategoryBreakdown({ categories }) {
  const activeCategories = categories.filter((item) => item.totalAmount > 0);
  if (!activeCategories.length) {
    return <EmptyState title="No category spending" description="Category totals will appear when you have expenses in this period." icon="chart" />;
  }
  const maximum = Math.max(...activeCategories.map((item) => item.totalAmount), 1);
  return <div className="space-y-5 px-5 py-5 sm:px-6">
    {activeCategories.map((item) => <div key={item.category}>
      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
        <span className="truncate font-medium capitalize text-slate-700">{item.category.replaceAll('_', ' ').toLowerCase()}</span>
        <span className="shrink-0 font-semibold text-ink">{formatAmount(item.totalAmount)} <span className="font-normal text-muted">({item.percentageOfTotal}%)</span></span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max((item.totalAmount / maximum) * 100, 2)}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-muted">{item.expenseCount} {item.expenseCount === 1 ? 'expense' : 'expenses'}</p>
    </div>)}
  </div>;
}

function StatusMetrics({ summary }) {
  const items = [
    { label: 'Total expenses', count: summary.totalExpenseCount, amount: summary.totalExpenseAmount, tone: 'text-brand-700' },
    { label: 'Approved spending', count: summary.approvedExpenseCount, amount: summary.approvedExpenseAmount, tone: 'text-success' },
    { label: 'Pending expenses', count: summary.pendingExpenseCount, amount: summary.pendingExpenseAmount, tone: 'text-warning' },
    { label: 'Rejected expenses', count: summary.rejectedExpenseCount, amount: summary.rejectedExpenseAmount, tone: 'text-danger' }
  ];
  return <section aria-label="Personal expense totals" className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 xl:grid-cols-4">
    {items.map((item) => <SummaryMetric
      key={item.label}
      label={item.label}
      value={formatAmount(item.amount)}
      detail={`${item.count.toLocaleString('en-IN')} ${item.count === 1 ? 'expense' : 'expenses'}`}
      tone={item.tone}
    />)}
  </section>;
}

export function EmployeeAnalyticsPage() {
  const [period, setPeriod] = useState('current-month');
  const params = useMemo(() => getPeriodRange(period), [period]);
  const loader = useCallback(loadEmployeeAnalytics, []);
  const resource = useApiResource(loader, params);
  const data = resource.data;
  const hasExpenses = Boolean(data?.summary?.totalExpenseCount);

  return <div className="space-y-7 sm:space-y-8">
    <PageHeader
      eyebrow="My workspace"
      title="Expense analytics"
      description="Explore your spending by review status, category, and month. These figures use your stored expense amount units."
      action={<Select
        label="Reporting period"
        name="analytics-period"
        value={period}
        onChange={(event) => setPeriod(event.target.value)}
        options={periodOptions}
        className="sm:min-w-64"
      />}
    />

    {resource.isLoading && <Card className="flex min-h-52 items-center justify-center p-6"><LoadingIndicator label="Loading your expense analytics…" /></Card>}
    {resource.error && <Alert tone="danger" title="Analytics could not be loaded">
      <p>{resource.error.message || 'Check your connection and try again.'}</p>
      <button type="button" onClick={resource.refetch} className="mt-2 font-semibold underline underline-offset-2">Try again</button>
    </Alert>}

    {data && <>
      <StatusMetrics summary={data.summary} />
      {!hasExpenses && <Alert tone="info" title="No expenses in this period">Choose another period or submit an expense to see your personal trends.</Alert>}

      <section aria-label="Personal monthly spending trend">
        <Card>
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-semibold text-ink">Monthly spending trend</h2>
            <p className="mt-1 text-xs text-muted">Total expense amount by month in the selected period</p>
          </div>
          {hasExpenses && data.months.length
            ? <div className="px-4 py-5 sm:px-6"><PeriodBars items={data.months} labelKey="monthName" valueKey="totalExpenseAmount" name="Personal monthly expense amount" /></div>
            : <EmptyState title="No monthly data" description="Monthly spending will appear when you have expenses in this period." icon="chart" />}
        </Card>
      </section>

      <section aria-label="Personal category spending">
        <Card>
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-semibold text-ink">Category spending</h2>
            <p className="mt-1 text-xs text-muted">Your amount and share of spending for each category</p>
          </div>
          <CategoryBreakdown categories={data.categoryAnalytics.categories} />
        </Card>
      </section>
    </>}
  </div>;
}
