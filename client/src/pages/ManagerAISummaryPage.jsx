import { useState } from 'react';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Input.jsx';
import { createManagerSummary } from '../services/aiManagerSummaryService.js';

const periods = [
  ['current-month', 'Current month'], ['previous-month', 'Previous month'],
  ['last-3-months', 'Last 3 months'], ['last-6-months', 'Last 6 months'],
  ['financial-year', 'Current financial year (April–March)']
].map(([value, label]) => ({ value, label }));

const amount = (value) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value || 0);

function SummarySection({ title, items, empty = 'No observations for this section.' }) {
  return <Card className="p-5 sm:p-6">
    <h2 className="text-base font-semibold text-ink">{title}</h2>
    {items?.length ? <ul className="mt-4 space-y-3">{items.map((item, index) => <li key={`${title}-${index}`} className="flex gap-3 text-sm leading-6 text-slate-700"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-600"/><span>{item}</span></li>)}</ul>
      : <p className="mt-3 text-sm text-muted">{empty}</p>}
  </Card>;
}

function Metric({ label, data }) {
  return <Card className="p-5">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
    <p className="mt-2 text-xl font-bold text-ink">{amount(data.amount)}</p>
    <p className="mt-1 text-xs text-muted">{data.count} expenses</p>
  </Card>;
}

export function ManagerAISummaryPage() {
  const [period, setPeriod] = useState('current-month');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      setResult(await createManagerSummary(period));
    } catch (requestError) {
      setError(requestError?.response?.data?.message || 'Manager summary could not be generated. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const facts = result?.facts;
  const ai = result?.aiSummary;

  return <div className="space-y-6">
    <PageHeader title="Manager AI summary" description="Review company expense activity and advisory observations for a selected reporting period." />
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="grid w-full gap-4 sm:max-w-3xl sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Select label="Reporting period" name="period" value={period} options={periods} onChange={(event) => setPeriod(event.target.value)} />
        <Button onClick={generate} disabled={loading}>{loading ? 'Generating…' : 'Generate summary'}</Button>
      </div>
      <p className="max-w-sm text-xs leading-5 text-muted">Advisory only. Backend figures are calculated from reports and do not alter expense records or approval decisions.</p>
    </Card>

    {error && <Alert tone="danger">{error}</Alert>}
    {loading && <Card className="p-8"><LoadingIndicator label="Generating summary from aggregated expense data…" /></Card>}
    {!loading && facts && ai && <>
      {facts.dataAvailability.currentPeriodHasExpenses || facts.dataAvailability.comparisonPeriodHasExpenses
        ? <>
          <Card className="border-brand-600/15 bg-blue-50/60 p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Executive summary · AI generated</p>
            <p className="mt-3 text-base leading-7 text-slate-800">{ai.executiveSummary}</p>
            <p className="mt-3 text-xs text-muted">Current period: {facts.dateRanges.current.startDate} to {facts.dateRanges.current.endDate} · Comparison: {facts.dateRanges.comparison.startDate} to {facts.dateRanges.comparison.endDate}</p>
          </Card>

          <section aria-label="Backend-calculated expense overview">
            <div className="mb-3"><h2 className="text-base font-semibold text-ink">Expense overview · backend calculated</h2><p className="mt-1 text-xs text-muted">Amounts use stored expense units; no currency code is stored.</p></div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Metric label="Total expenses" data={{ count: facts.current.totalExpenseCount, amount: facts.current.totalExpenseAmount }} />
              <Metric label="Approved" data={facts.current.approved} />
              <Metric label="Pending" data={facts.current.pending} />
              <Metric label="Rejected" data={facts.current.rejected} />
            </div>
          </section>

          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-semibold text-ink">Period comparisons · backend calculated</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{Object.entries(facts.changes).map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-4"><p className="text-xs capitalize text-muted">{label.replaceAll(/([A-Z])/g, ' $1')}</p><p className="mt-1 font-semibold text-ink">{value > 0 ? '+' : ''}{amount(value)}</p></div>)}</div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-5 sm:p-6"><h2 className="text-base font-semibold text-ink">Major spending categories · backend figures</h2><div className="mt-4 divide-y divide-line">{facts.categories.map((item) => <div key={item.category} className="flex justify-between gap-4 py-3 text-sm"><span className="text-slate-700">{item.category.replaceAll('_', ' ')}</span><span className="font-semibold text-ink">{amount(item.totalAmount)} <span className="font-normal text-muted">({item.expenseCount})</span></span></div>)}</div>{!facts.categories.length && <p className="mt-3 text-sm text-muted">No category data available.</p>}<p className="mt-4 border-t border-line pt-4 text-xs font-semibold text-muted">AI observations: {ai.majorSpendingCategories.map((category) => category.replaceAll('_', ' ')).join(', ') || 'none returned'}</p></Card>
            <Card className="p-5 sm:p-6"><h2 className="text-base font-semibold text-ink">Department spending</h2><div className="mt-4 divide-y divide-line">{facts.departments.map((item) => <div key={item.department} className="flex justify-between gap-4 py-3 text-sm"><span className="text-slate-700">{item.department}</span><span className="text-right font-semibold text-ink">{amount(item.totalExpenseAmount)} <span className="block text-xs font-normal text-muted">{item.totalExpenseCount} expenses</span></span></div>)}</div>{!facts.dataAvailability.departmentAnalyticsAvailable && <p className="mt-3 text-sm text-muted">Department reporting data is unavailable for this period.</p>}</Card>
          </div>

          <Card className="p-5 sm:p-6"><h2 className="text-base font-semibold text-ink">Monthly spending trend · backend calculated</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{facts.monthly.map((month) => <div key={`${month.year}-${month.month}`} className="rounded-xl bg-slate-50 p-4"><p className="text-sm font-medium text-slate-700">{month.monthName} {month.year}</p><p className="mt-1 font-semibold text-ink">{amount(month.totalExpenseAmount)}</p><p className="mt-1 text-xs text-muted">{month.totalExpenseCount} expenses</p></div>)}</div>{!facts.monthly.length && <p className="mt-3 text-sm text-muted">Monthly data is unavailable for this period.</p>}</Card>

          <Card className="overflow-hidden"><div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="font-semibold text-ink">Anonymous employee spending ranking</h2><p className="mt-1 text-xs text-muted">Backend report ranking; employee names and IDs are withheld from AI prompts and summary output.</p></div>{facts.anonymousEmployeeSpending.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-slate-50 text-xs text-muted"><tr><th className="px-5 py-3">Rank</th><th className="px-4 py-3">Expenses</th><th className="px-4 py-3">Total amount</th><th className="px-5 py-3">Pending amount</th></tr></thead><tbody className="divide-y divide-line">{facts.anonymousEmployeeSpending.map((employee) => <tr key={employee.rank}><td className="px-5 py-3">{employee.rank}</td><td className="px-4 py-3">{employee.expenseCount}</td><td className="px-4 py-3 font-medium">{amount(employee.totalAmount)}</td><td className="px-5 py-3">{amount(employee.pendingAmount)}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-muted">No employee spending data available.</p>}</Card>

          <div className="grid gap-5 xl:grid-cols-2">
            <SummarySection title="Overall expense observations" items={ai.overallExpenseObservations} />
            <SummarySection title="Department observations" items={ai.departmentObservations} />
            <SummarySection title="Pending approval observations" items={ai.pendingApprovalObservations} />
            <SummarySection title="Unusual patterns for human review" items={ai.unusualPatternsForHumanReview} />
            <SummarySection title="Cost-saving opportunities" items={ai.costSavingOpportunities} />
            <SummarySection title="Management recommendations" items={ai.managementRecommendations} />
            <SummarySection title="Important limitations" items={ai.importantLimitations} />
          </div>
        </>
        : <Alert tone="info">No expense activity was found for this period or its comparison. No AI generation was needed.</Alert>}
      <p className="text-xs leading-5 text-muted">{result.disclaimer}</p>
    </>}
    {!loading && !error && !result && <Card className="p-8 text-center"><p className="text-sm text-muted">Choose a reporting period and generate a summary.</p></Card>}
  </div>;
}
