import { useCallback, useEffect, useState } from 'react';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Input.jsx';
import { getExpenseInsights } from '../services/aiExpenseInsightsService.js';

const periods = [
  ['current-month', 'Current month'], ['previous-month', 'Previous month'],
  ['last-3-months', 'Last 3 months'], ['last-6-months', 'Last 6 months'],
  ['financial-year', 'Current financial year (April–March)']
].map(([value, label]) => ({ value, label }));

const amount = (value) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value || 0);

function InsightList({ title, entries, emptyMessage }) {
  return <Card className="p-5 sm:p-6">
    <h2 className="text-base font-semibold text-ink">{title}</h2>
    {entries?.length ? <ul className="mt-4 space-y-3">{entries.map((entry, index) => <li key={`${index}-${entry}`} className="flex gap-3 text-sm leading-6 text-slate-700"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600"/><span>{entry}</span></li>)}</ul>
      : <p className="mt-3 text-sm text-muted">{emptyMessage}</p>}
  </Card>;
}

function AmountCard({ label, value, count }) {
  return <Card className="p-5">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
    <p className="mt-2 text-2xl font-bold text-ink">{amount(value)}</p>
    <p className="mt-1 text-xs text-muted">{count} expense{count === 1 ? '' : 's'} · stored amount units</p>
  </Card>;
}

function periodDescription(range) {
  return `${range.startDate} to ${range.endDate}`;
}

export function AIExpenseInsightsPage() {
  const [period, setPeriod] = useState('current-month');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (selectedPeriod) => {
    setLoading(true);
    setError('');
    try {
      setResult(await getExpenseInsights(selectedPeriod));
    } catch (requestError) {
      setResult(null);
      setError(requestError?.response?.data?.message || 'Expense insights could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(period); }, [period, load]);

  const facts = result?.facts;
  const ai = result?.aiInsights;
  const selected = periods.find(({ value }) => value === period)?.label;

  return <div className="space-y-6">
    <PageHeader title="AI expense insights" description="Review historical spending patterns and practical cost-saving ideas." />
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-xl">
        <p className="text-sm font-semibold text-ink">Advisory analysis</p>
        <p className="mt-1 text-sm leading-6 text-muted">Backend-calculated figures are shown separately from AI observations. Insights do not make approval decisions or change expense records.</p>
      </div>
      <div className="w-full sm:max-w-xs">
        <Select label="Reporting period" name="period" value={period} options={periods} onChange={(event) => setPeriod(event.target.value)} />
      </div>
    </Card>

    {error && <Alert tone="danger">{error}</Alert>}
    {loading && <Card className="p-8"><LoadingIndicator label="Analyzing aggregated expenses…" /></Card>}
    {!loading && !error && facts && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AmountCard label="Approved spending" value={facts.current.approvedExpenseAmount} count={facts.current.approvedExpenseCount} />
        <AmountCard label="Pending spending" value={facts.current.pendingExpenseAmount} count={facts.current.pendingExpenseCount} />
        <AmountCard label="Rejected spending" value={facts.current.rejectedExpenseAmount} count={facts.current.rejectedExpenseCount} />
        <AmountCard label="Total submitted" value={facts.current.totalExpenseAmount} count={facts.current.totalExpenseCount} />
      </div>

      {facts.current.totalExpenseCount === 0 && facts.comparison.totalExpenseCount === 0
        ? <Alert tone="info">No expense records were found for this period or its comparison period.</Alert>
        : <>
          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-semibold text-ink">Period comparison</h2>
            <p className="mt-1 text-sm text-muted">{periodDescription(facts.currentRange)} compared with {periodDescription(facts.comparisonRange)}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(facts.changes).map(([key, change]) => <div key={key} className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold capitalize text-muted">{key} amount</p>
                <p className="mt-1 font-semibold text-ink">{change.amountChange > 0 ? '+' : ''}{amount(change.amountChange)}</p>
                <p className="mt-1 text-xs text-muted">{change.amountDirection}{change.amountPercentChange === null ? ' · no comparison baseline' : ` · ${change.amountPercentChange}%`}</p>
              </div>)}
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-5 sm:p-6">
              <h2 className="text-base font-semibold text-ink">Category spending</h2>
              <p className="mt-1 text-sm text-muted">Backend-calculated totals for {selected?.toLowerCase()}.</p>
              <div className="mt-4 space-y-4">{facts.categories.filter((item) => item.expenseCount > 0).map((item) => <div key={item.category}>
                <div className="mb-1 flex justify-between gap-4 text-sm"><span className="font-medium text-slate-700">{item.category}</span><span className="text-slate-600">{amount(item.totalAmount)} · {item.percentageOfTotal}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600" style={{ width: `${Math.min(item.percentageOfTotal, 100)}%` }} /></div>
              </div>)}</div>
              {!facts.categories.some((item) => item.expenseCount > 0) && <p className="mt-3 text-sm text-muted">No category totals are available.</p>}
            </Card>
            <Card className="p-5 sm:p-6">
              <h2 className="text-base font-semibold text-ink">Monthly spending</h2>
              <div className="mt-4 divide-y divide-line">{facts.monthly.map((month) => <div key={`${month.year}-${month.month}`} className="flex justify-between gap-4 py-3 text-sm"><span className="text-slate-600">{month.monthName} {month.year}</span><span className="font-medium text-ink">{amount(month.totalAmount)} <span className="font-normal text-muted">({month.expenseCount})</span></span></div>)}</div>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <InsightList title="Overall summary and observations" entries={[ai.overallSummary, ...ai.keyObservations]} emptyMessage="No observations are available." />
            <InsightList title="Category observations" entries={ai.categoryInsights} emptyMessage="No category observations are available." />
            <InsightList title="Monthly trend observations" entries={ai.monthlyTrendInsights} emptyMessage="No monthly trend observations are available." />
            <InsightList title="Unusual patterns for human review" entries={ai.unusualPatternsForReview} emptyMessage="No unusual patterns were identified for review." />
            <InsightList title="Cost-saving suggestions" entries={ai.costSavingSuggestions} emptyMessage="No suggestions are available." />
            <InsightList title="Actionable recommendations" entries={ai.recommendations} emptyMessage="No recommendations are available." />
          </div>
        </>}
      <p className="text-xs leading-5 text-muted">{result.disclaimer} Amounts use the stored expense units; expense records do not include a currency code.</p>
      <div className="flex justify-end"><Button variant="secondary" onClick={() => load(period)}>Refresh insights</Button></div>
    </>}
    {!loading && !error && !facts && <Card className="p-8 text-center"><p className="text-sm text-muted">Select a period to view insights.</p></Card>}
  </div>;
}
