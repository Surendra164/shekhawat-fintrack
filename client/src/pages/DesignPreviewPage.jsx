import { useState } from 'react';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { AmountInput } from '../components/ui/AmountInput.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../components/ui/Table.jsx';
import { DateInput } from '../components/ui/DateInput.jsx';
import { ExpenseStatusBadge } from '../components/ui/ExpenseStatusBadge.jsx';
import { FileUpload } from '../components/ui/FileUpload.jsx';
import { FormActions } from '../components/ui/FormActions.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Input, Select } from '../components/ui/Input.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { RoleBadge } from '../components/ui/RoleBadge.jsx';
import { SearchInput } from '../components/ui/SearchInput.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { Textarea } from '../components/ui/Textarea.jsx';
import { validateCalendarDate, validatePositiveAmount, validateRequired } from '../utils/formValidation.js';

const expenses = [
  { id: 'preview-1', name: 'Aarav Mehta', initials: 'AM', color: 'bg-violet-100 text-violet-700', detail: 'Client visit | TRV-2408', category: 'Travel', date: '08 Dec, 2026', amount: 12450, status: 'PENDING' },
  { id: 'preview-2', name: 'Isha Kapoor', initials: 'IK', color: 'bg-amber-100 text-amber-700', detail: 'Team lunch | FNB-2407', category: 'Food & dining', date: '07 Dec, 2026', amount: 4280, status: 'APPROVED' },
  { id: 'preview-3', name: 'Kabir Singh', initials: 'KS', color: 'bg-cyan-100 text-cyan-800', detail: 'Office supplies | OFF-2406', category: 'Supplies', date: '06 Dec, 2026', amount: 8760, status: 'APPROVED' },
  { id: 'preview-4', name: 'Mira Joshi', initials: 'MJ', color: 'bg-rose-100 text-rose-700', detail: 'Hotel stay | HOS-2405', category: 'Accommodation', date: '05 Dec, 2026', amount: 16900, status: 'REJECTED' }
];

const bars = [
  { month: 'Jul', height: 44 }, { month: 'Aug', height: 63 }, { month: 'Sep', height: 52 },
  { month: 'Oct', height: 76 }, { month: 'Nov', height: 60 }, { month: 'Dec', height: 88 }
];

function MetricCard({ icon, label, value, change, note, tone = 'blue' }) {
  const iconTone = tone === 'teal' ? 'bg-teal-50 text-accent-700' : tone === 'amber' ? 'bg-warning-soft text-warning' : tone === 'green' ? 'bg-success-soft text-success' : 'bg-blue-50 text-brand-700';
  return (
    <Card className="p-5 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <span className={`grid size-10 place-items-center rounded-xl ${iconTone}`}><Icon name={icon} size={19}/></span>
        <button type="button" aria-label={`${label} options`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><Icon name="more" size={18}/></button>
      </div>
      <p className="mt-4 text-xs font-medium text-muted">{label}</p>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="text-[1.65rem] font-bold tracking-tight text-ink">{value}</p>
        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-success"><Icon name="arrowUp" size={13}/>{change}</span>
      </div>
      <p className="mt-1.5 text-[11px] text-muted">{note}</p>
    </Card>
  );
}

function SpendChart() {
  return (
    <div className="mt-8">
      <div className="relative h-52 border-b border-l border-line px-4 pb-7 pt-2 sm:h-60">
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-7 pl-4">
          {[0, 1, 2, 3].map((line) => <span key={line} className="border-t border-dashed border-slate-100" />)}
        </div>
        <div className="relative flex h-full items-end justify-around gap-3 sm:gap-7">
          {bars.map((bar) => (
            <div key={bar.month} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
              <span className="hidden text-[10px] font-medium text-slate-500 sm:block">{bar.month === 'Dec' ? '₹1.8L' : `₹${Math.round(bar.height * 1.72)}k`}</span>
              <div className={`w-full max-w-12 rounded-t-lg transition-colors ${bar.month === 'Dec' ? 'bg-brand-700' : 'bg-blue-100 hover:bg-blue-200'}`} style={{ height: `${bar.height}%` }} />
              <span className="absolute -bottom-6 text-[10px] font-medium text-muted">{bar.month}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-9 flex items-center justify-between text-[11px] text-muted">
        <span>Jul – Dec 2026</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-sm bg-brand-700"/>Monthly spend</span>
      </div>
    </div>
  );
}

function RecentExpenses({ statusFilter, onStatusFilterChange, onViewExpense }) {
  const visibleExpenses = statusFilter === 'ALL'
    ? expenses
    : expenses.filter((expense) => expense.status === statusFilter);
  const columns = [
    {
      key: 'name', header: 'Employee', sortable: true,
      render: (_value, expense) => <div className="flex items-center gap-3"><span className={`grid size-9 shrink-0 place-items-center rounded-full text-[10px] font-bold ${expense.color}`}>{expense.initials}</span><span><span className="block text-xs font-semibold text-ink">{expense.name}</span><span className="mt-1 block text-[10px] text-muted">{expense.detail}</span></span></div>
    },
    { key: 'category', header: 'Category', sortable: true },
    { key: 'date', header: 'Submitted', sortable: true },
    { key: 'amount', header: 'Amount', sortable: true, render: (amount) => <span className="font-semibold text-ink">Rs. {amount.toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (status) => <ExpenseStatusBadge status={status}/> }
  ];
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-5 sm:px-6"><h2 className="text-sm font-bold text-ink">Recent expenses</h2><p className="mt-1 text-xs text-muted">A quick look at sample expense rows</p></div>
      <div className="p-4 sm:p-5">
        <DataTable
          caption="Sample recent expenses"
          columns={columns}
          data={visibleExpenses}
          getRowId={(expense) => expense.id}
          searchable
          searchLabel="Search sample expenses"
          searchPlaceholder="Search name, category, or status"
          sortable
          paginate
          pageSize={3}
          emptyTitle="No sample expenses match"
          emptyDescription="Try another search or change the status filter."
          filters={[{ key: 'status', label: 'Status', value: statusFilter, options: [{ value: 'ALL', label: 'All statuses' }, { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }], onChange: onStatusFilterChange }]}
          rowActions={(expense) => <Button variant="subtle" size="icon" className="size-9 min-h-9" aria-label={`View sample expense from ${expense.name}`} onClick={() => onViewExpense(expense)}><Icon name="search" size={16}/></Button>}
        />
      </div>
    </Card>
  );
}

function PreviewExpenseForm() {
  const initialForm = { title: '', category: 'TRAVEL', expenseDate: '', amount: '', description: '' };
  const [form, setForm] = useState(initialForm);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setNotice('');
  };

  const reset = () => {
    setForm(initialForm);
    setFile(null);
    setErrors({});
    setNotice('');
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextErrors = {
      title: validateRequired(form.title, 'Expense title'),
      expenseDate: form.expenseDate ? validateCalendarDate(form.expenseDate) : 'Expense date is required.',
      amount: validatePositiveAmount(form.amount)
    };
    Object.keys(nextErrors).forEach((key) => { if (!nextErrors[key]) delete nextErrors[key]; });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setNotice(`Sample fields look valid${file ? `; ${file.name} passed the file checks` : ''}. No data was submitted.`);
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-5 sm:px-6"><h2 className="text-sm font-bold text-ink">Reusable form fields</h2><p className="mt-1 text-xs text-muted">Controlled preview inputs with inline validation. This form does not submit data.</p></div>
      <form noValidate onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
        {notice && <Alert tone="success" title="Preview validation complete">{notice}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Expense title" name="preview-expense-title" placeholder="For example, client travel" required value={form.title} error={errors.title} onChange={update('title')} />
          <Select label="Category" name="preview-expense-category" value={form.category} onChange={update('category')} options={[{ value: 'TRAVEL', label: 'Travel' }, { value: 'FOOD', label: 'Food' }, { value: 'OFFICE_SUPPLIES', label: 'Office supplies' }]} />
          <DateInput label="Expense date" name="preview-expense-date" required value={form.expenseDate} error={errors.expenseDate} onChange={update('expenseDate')} />
          <AmountInput label="Amount" name="preview-expense-amount" required placeholder="0.00" value={form.amount} error={errors.amount} onChange={update('amount')} />
        </div>
        <Textarea label="Description" name="preview-expense-description" placeholder="Add a little context" rows={3} value={form.description} onChange={update('description')} />
        <FileUpload name="preview-receipt" file={file} onFileChange={(nextFile) => setFile(nextFile)} />
        <FormActions submitLabel="Check preview fields" cancelLabel="Reset fields" onCancel={reset} />
      </form>
    </Card>
  );
}

function ComponentShowcase() {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-5 sm:px-6"><h2 className="text-sm font-bold text-ink">Reusable UI components</h2><p className="mt-1 text-xs text-muted">A small preview of the shared interface building blocks.</p></div>
      <div className="grid gap-7 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
        <div className="space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Buttons & badges</p><div className="flex flex-wrap gap-2"><Button size="sm">Primary</Button><Button size="sm" variant="secondary">Secondary</Button></div><div className="flex flex-wrap gap-2"><ExpenseStatusBadge status="APPROVED"/><ExpenseStatusBadge status="PENDING"/><ExpenseStatusBadge status="REJECTED"/></div><RoleBadge role="MANAGER"/></div>
        <div className="space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Search & notice</p><SearchInput label="Quick sample search" placeholder="Search preview"/><Alert tone="info">Notifications use a shared alert component.</Alert></div>
        <div className="space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Loading</p><LoadingIndicator label="Loading preview rows"/><Skeleton className="h-3 w-full"/><Skeleton className="h-3 w-2/3"/><Skeleton shape="circle" className="size-9"/></div>
        <div className="space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-muted">Empty state</p><EmptyState title="No matching records" description="Adjust filters to see sample results." icon="receipt"/></div>
      </div>
    </Card>
  );
}

export function DesignPreviewPage() {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmationNotice, setConfirmationNotice] = useState(false);

  return (
    <div className="space-y-7 sm:space-y-8">
      <PageHeader
        eyebrow="Monday, 07 December 2026 · Sample data"
        title="Expense overview"
        description="A clear view of team spending and review activity. This screen demonstrates the FinTrack design system with sample preview data."
        action={<Button className="w-full sm:w-auto"><Icon name="download" size={17}/>Export report</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon="wallet" label="Total expenses" value="₹ 8,42,680" change="12.8%" note="Compared with last month" />
        <MetricCard icon="clock" label="Awaiting review" value="₹ 1,24,560" change="8.2%" note="Across 08 submissions" tone="amber" />
        <MetricCard icon="check" label="Approved this month" value="₹ 6,92,400" change="6.4%" note="42 expenses approved" tone="teal" />
        <MetricCard icon="receipt" label="Average claim" value="₹ 5,840" change="3.1%" note="Across the last 30 days" tone="green" />
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,0.9fr)]">
      <Card className="min-w-0 p-5 sm:p-panel">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h2 className="text-sm font-bold text-ink">Spending activity</h2><p className="mt-1 text-xs text-muted">Expense totals over the last six months</p></div>
            <Select aria-label="Chart period" className="w-36" defaultValue="6m" options={[{ value: '6m', label: 'Last 6 months' }, { value: '12m', label: 'Last 12 months' }]} />
          </div>
          <SpendChart />
        </Card>
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between"><div><h2 className="text-sm font-bold text-ink">Expense breakdown</h2><p className="mt-1 text-xs text-muted">By category · sample period</p></div><button type="button" aria-label="Breakdown options" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-slate-100"><Icon name="more" size={18}/></button></div>
          <div className="mt-6 flex items-end gap-2"><span className="text-2xl font-bold tracking-tight text-ink">₹ 8.42L</span><Badge tone="success">+8.4%</Badge></div>
          <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-slate-100"><span className="w-[38%] bg-brand-700"/><span className="w-[26%] bg-accent-600"/><span className="w-[19%] bg-sky-300"/><span className="w-[17%] bg-slate-300"/></div>
          <div className="mt-6 space-y-4">
            {[['Travel', '38%', '₹ 3,20,218', 'bg-brand-700'], ['Food & dining', '26%', '₹ 2,19,097', 'bg-accent-600'], ['Accommodation', '19%', '₹ 1,60,109', 'bg-sky-300'], ['Other', '17%', '₹ 1,43,256', 'bg-slate-300']].map(([label, percent, amount, color]) => (
              <div key={label} className="flex items-center gap-3"><span className={`size-2 rounded-full ${color}`}/><span className="flex-1 text-xs font-medium text-slate-600">{label}</span><span className="w-10 text-right text-[11px] text-muted">{percent}</span><span className="w-24 text-right text-xs font-semibold text-ink">{amount}</span></div>
            ))}
          </div>
          <div className="mt-6 border-t border-line pt-4"><button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-900">View category report <Icon name="chevron" size={14}/></button></div>
        </Card>
      </div>

      <RecentExpenses statusFilter={statusFilter} onStatusFilterChange={setStatusFilter} onViewExpense={setSelectedExpense} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.65fr)]">
        <PreviewExpenseForm />
        <Card className="h-fit p-5 sm:p-6">
          <h2 className="text-sm font-bold text-ink">Dialog previews</h2>
          <p className="mt-1 text-xs leading-5 text-muted">Review the shared modal and confirmation patterns. Actions here are local UI previews only.</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row lg:flex-col xl:flex-row">
            <Button variant="secondary" onClick={() => setSelectedExpense(expenses[0])}>Open sample modal</Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>Open confirmation</Button>
          </div>
          {confirmationNotice && <Alert tone="success" className="mt-4" onDismiss={() => setConfirmationNotice(false)}>Preview confirmation only. No expense record changed.</Alert>}
          <div className="mt-6 border-t border-line pt-5"><EmptyState title="No files attached" description="Optional content can use the shared empty state." icon="receipt"/></div>
        </Card>
      </div>
      <ComponentShowcase />
      <p className="pb-2 text-center text-[10px] text-muted">Design preview | All figures and profile details on this page are sample content.</p>

      <Modal open={Boolean(selectedExpense)} onClose={() => setSelectedExpense(null)} title={selectedExpense ? `Sample expense from ${selectedExpense.name}` : 'Sample expense'} description="Sample content only. No backend record was loaded." size="sm">
        {selectedExpense && <div className="space-y-4">
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium text-slate-600">Status</span><ExpenseStatusBadge status={selectedExpense.status}/></div>
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium text-slate-600">Category</span><span className="text-sm font-semibold text-ink">{selectedExpense.category}</span></div>
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium text-slate-600">Amount</span><span className="text-sm font-semibold text-ink">Rs. {selectedExpense.amount.toLocaleString('en-IN')}</span></div>
          <div className="flex justify-end border-t border-line pt-4"><Button variant="secondary" onClick={() => setSelectedExpense(null)}>Close</Button></div>
        </div>}
      </Modal>
      <ConfirmDialog
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => { setConfirmOpen(false); setConfirmationNotice(true); }}
        title="Confirm preview action?"
        description="This only demonstrates the confirmation dialog. It will not change or submit any expense data."
        confirmLabel="Confirm preview"
      />
    </div>
  );
}
