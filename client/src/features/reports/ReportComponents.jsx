import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { EXPENSE_CATEGORIES } from '../expenses/ExpenseForm.jsx';

export const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' }, { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }
];
export const CATEGORY_OPTIONS = [{ value: '', label: 'All categories' }, ...EXPENSE_CATEGORIES];

export const EMPTY_FILTERS = Object.freeze({ startDate: '', endDate: '', employeeId: '', department: '', category: '', status: '', year: '' });

export function formatAmount(value, fractionDigits = 0) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: fractionDigits || 2 }).format(value ?? 0);
}

export function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

export function reportCategory(value) {
  return value?.replaceAll('_', ' ') || '—';
}

export function buildFilters(draft, keys = Object.keys(draft)) {
  return Object.fromEntries(keys.filter((key) => draft[key] !== undefined && draft[key] !== '').map((key) => [key, draft[key]]));
}

export function ReportFilterBar({ draft, setDraft, fields, onApply, onClear, error }) {
  const update = (name, value) => setDraft((current) => ({ ...current, [name]: value }));
  return <Card className="p-4 sm:p-5"><form onSubmit={(event) => { event.preventDefault(); onApply(); }} className="space-y-4">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{fields.map((field) => {
      const common = { key: field.name, name: `report-${field.name}`, label: field.label, value: draft[field.name] || '', onChange: (event) => update(field.name, event.target.value), className: field.className || '' };
      if (field.type === 'select') return <Select {...common} options={field.options}/>;
      return <Input {...common} type={field.type || 'text'} placeholder={field.placeholder} min={field.min} max={field.max} step={field.step} maxLength={field.maxLength}/>;
    })}</div>
    {error && <Alert tone="danger" title="Check report filters">{error}</Alert>}
    <div className="flex flex-wrap gap-2"><Button type="submit">Apply filters</Button><Button type="button" variant="secondary" onClick={onClear}>Clear filters</Button></div>
  </form></Card>;
}

export function useReportFilterState(initial = EMPTY_FILTERS) {
  const [draft, setDraft] = useState(() => ({ ...EMPTY_FILTERS, ...initial }));
  const [applied, setApplied] = useState(() => buildFilters({ ...EMPTY_FILTERS, ...initial }));
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const apply = (options = {}) => {
    const { yearDatesMutuallyExclusive = false } = options;
    if (draft.startDate && draft.endDate && draft.startDate > draft.endDate) { setError('Start date must be on or before end date.'); return false; }
    if (yearDatesMutuallyExclusive && draft.year && (draft.startDate || draft.endDate)) { setError('Choose a year or a date range. The report API does not allow both together.'); return false; }
    if (draft.year && (!/^\d{4}$/.test(draft.year) || Number(draft.year) < 1900 || Number(draft.year) > 9999)) { setError('Enter a year between 1900 and 9999.'); return false; }
    setError('');
    setPage(1);
    setApplied(buildFilters(draft));
    return true;
  };
  const clear = (nextInitial = EMPTY_FILTERS) => {
    const next = { ...EMPTY_FILTERS, ...nextInitial };
    setDraft(next); setApplied(buildFilters(next)); setPage(1); setError('');
  };
  return { draft, setDraft, applied, setApplied, page, setPage, error, apply, clear };
}

export function ReportState({ resource, retry, empty, children }) {
  if (resource.isLoading) return <div className="space-y-3 p-6" role="status" aria-label="Loading report"><div className="h-4 w-2/5 animate-pulse rounded bg-slate-100"/><div className="h-28 animate-pulse rounded-xl bg-slate-100"/></div>;
  if (resource.error) return <div className="p-6"><p className="text-sm font-medium text-danger">{resource.error.message || 'Unable to load this report.'}</p><Button variant="secondary" size="sm" className="mt-3" onClick={retry}>Try again</Button></div>;
  if (empty) return <EmptyState title="No report data found" description="Try adjusting the filters or date range." icon="chart"/>;
  return children;
}

export function ReportPagination({ pagination, page, setPage }) {
  if (!pagination || pagination.totalItems === 0) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 sm:px-6"><p className="text-xs text-muted">Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} results</p><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(current - 1, 1))}>Previous</Button><Button variant="secondary" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>;
}

export function ReportNavigation({ basePath }) {
  const links = [
    ['Expenses', basePath], ['Employees', `${basePath}/employees`], ['Departments', `${basePath}/departments`],
    ['Monthly & Yearly', `${basePath}/periods`], ['Financial Summary', `${basePath}/financial-summary`]
  ];
  return <nav aria-label="Report sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">{links.map(([label, to]) => <Link key={to} to={to} className="shrink-0 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-brand-500 hover:text-brand-700">{label}</Link>)}</nav>;
}

export function SummaryMetric({ label, value, detail, tone = 'text-ink' }) {
  return <Card className="p-5"><p className="text-xs font-semibold text-muted">{label}</p><p className={`mt-2 text-2xl font-bold tracking-tight ${tone}`}>{value}</p>{detail && <p className="mt-1 text-xs text-muted">{detail}</p>}</Card>;
}

export function PeriodBars({ items, labelKey, valueKey, name }) {
  if (!items?.length) return <EmptyState title="No periods to display" description="Choose a year or complete date range to view period totals." icon="chart"/>;
  const max = Math.max(...items.map((item) => item[valueKey] || 0), 1);
  return <div className="overflow-x-auto"><div className="flex h-56 min-w-[640px] items-end gap-3 px-2" role="img" aria-label={name}>{items.map((item, index) => <div key={`${item.year}-${item.month ?? index}`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><span className="sr-only">{item[labelKey]}: {formatAmount(item[valueKey])}</span><div title={`${item[labelKey]}: ${formatAmount(item[valueKey])}`} className="w-full max-w-14 rounded-t-md bg-brand-600 transition-colors group-hover:bg-accent-600" style={{ height: `${Math.max((item[valueKey] / max) * 100, item[valueKey] ? 5 : 1)}%` }}/><span className="text-[10px] text-muted">{item[labelKey]}</span></div>)}</div></div>;
}
