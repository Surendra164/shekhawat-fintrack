import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SearchInput } from '../components/ui/SearchInput.jsx';

const guides = [
  {
    id: 'getting-started', title: 'Getting started', icon: 'grid', audience: ['ADMIN', 'MANAGER', 'USER', 'GUEST'],
    description: 'Find the right place to begin in your workspace.',
    steps: {
      ADMIN: ['Open the Admin dashboard for organization activity.', 'Use Employee management to maintain company accounts.', 'Open Organization Settings to review expense policy and company details.'],
      MANAGER: ['Open the Manager dashboard for team activity.', 'Use the Review queue to process pending expenses.', 'Use Team reports for expense and department summaries.'],
      USER: ['Open your dashboard to review your expense activity.', 'Submit a new expense from Submit expense.', 'Follow decisions and update pending items in My expenses.'],
      GUEST: ['Sign in with your FinTrack account to open your role-specific workspace.', 'Your available pages depend on your assigned role.']
    }
  },
  {
    id: 'expense-submission', title: 'Expense submission', icon: 'plus', audience: ['USER'],
    description: 'Submit an expense for Manager review.', href: '/employee/expenses/new', linkLabel: 'Submit an expense',
    steps: ['Open Submit expense.', 'Enter the title, category, amount, date, and payment method. Add a vendor or other optional details when available.', 'Attach a receipt if required by your organization policy, then submit. The expense enters the pending review workflow.']
  },
  {
    id: 'receipt-upload', title: 'Receipt uploads', icon: 'upload', audience: ['USER'],
    description: 'Attach a supported receipt image to an expense.', href: '/employee/expenses/new', linkLabel: 'Open expense submission',
    steps: ['Use the receipt upload field on the expense form.', 'Choose a JPEG, PNG, or WebP image no larger than 5 MB.', 'If the upload is rejected, check the file type and size. Organization settings may require a receipt for every expense or above a configured amount.']
  },
  {
    id: 'expense-tracking', title: 'Expense tracking', icon: 'receipt', audience: ['USER'],
    description: 'Find submitted expenses and follow their status.', href: '/employee/expenses', linkLabel: 'View my expenses',
    steps: ['Open My expenses to search, filter, and review your submissions.', 'Open an expense to see its details and review status.', 'You can edit or delete an expense while it is pending. Reviewed expenses are read-only.']
  },
  {
    id: 'manager-tracking', title: 'Team expense tracking', icon: 'receipt', audience: ['MANAGER'],
    description: 'Review pending submissions and explore team reports.', href: '/manager/review-queue', linkLabel: 'Open the review queue',
    steps: ['Open Review queue to see pending submissions.', 'Select an expense to review its details and receipt.', 'Use Team reports for employee, department, period, and financial summaries.']
  },
  {
    id: 'manager-approval', title: 'Manager approval guide', icon: 'check', audience: ['MANAGER'],
    description: 'Approve or reject submitted expenses.', href: '/manager/review-queue', linkLabel: 'Review pending expenses',
    steps: ['Open an item from the Review queue and review its details and receipt.', 'Approve the expense, or reject it with a clear reason for the employee.', 'The employee receives a notification with the decision. A decision cannot be changed through the review actions.']
  },
  {
    id: 'admin-employees', title: 'Employee management', icon: 'users', audience: ['ADMIN'],
    description: 'Create and maintain employee and Manager accounts.', href: '/admin/employees', linkLabel: 'Manage employees',
    steps: ['Open Employee management.', 'Create a Manager or Employee account, or search for an existing account.', 'Update supported profile fields, activate or deactivate accounts, or remove a regular employee account. The initial password is not shown again after creation.']
  },
  {
    id: 'organization-settings', title: 'Organization Settings', icon: 'settings', audience: ['ADMIN'],
    description: 'Configure company information and expense submission policy.', href: '/admin/settings', linkLabel: 'Open Organization Settings',
    steps: ['Open Organization Settings from the Admin workspace.', 'Update company details and contact information as needed.', 'Set whether submissions are enabled, the maximum expense amount, and receipt requirements. Choose the financial year start month, then save your changes.']
  }
];

const faqs = [
  { question: 'How do I get started with FinTrack?', answer: 'Sign in with your account to open the workspace and role-specific pages available to you.', audience: ['GUEST'], keywords: 'getting started login sign in account' },
  { question: 'Where do I submit a new expense?', answer: 'Employees can use Submit expense in the sidebar or the employee dashboard. The expense is submitted as pending for Manager review.', audience: ['USER'], keywords: 'new expense submit pending' },
  { question: 'Which receipt image files can I upload?', answer: 'Receipt uploads accept JPEG, PNG, or WebP images up to 5 MB. Your organization may require a receipt for all expenses or above a configured amount.', audience: ['USER'], keywords: 'receipt image file type size upload' },
  { question: 'Can I edit an expense after submitting it?', answer: 'You can edit or delete your own expense while it is pending. Once approved or rejected, the expense is read-only.', audience: ['USER'], keywords: 'edit delete pending approved rejected' },
  { question: 'Where can I check an expense decision?', answer: 'Open My expenses and select the expense to view its status and review details. Notifications also link to the related expense.', audience: ['USER'], keywords: 'track status decision notification' },
  { question: 'How do I approve or reject an expense?', answer: 'Open Review queue, select a pending expense, inspect its details, and choose approve or reject. A rejection requires a reason.', audience: ['MANAGER'], keywords: 'approval reject manager review queue reason' },
  { question: 'Where can I see team expense trends?', answer: 'Use the Manager reports pages for expense, employee, department, period, and financial summaries.', audience: ['MANAGER'], keywords: 'reports team trends financial summary' },
  { question: 'How do I add an employee or Manager account?', answer: 'Open Employee management and create an account with the appropriate role. New accounts can be created as Employee or Manager.', audience: ['ADMIN'], keywords: 'create add employee manager account' },
  { question: 'Where are receipt rules and expense limits configured?', answer: 'Open Organization Settings to configure the submission maximum, receipt requirements, and whether new submissions are enabled.', audience: ['ADMIN'], keywords: 'organization settings receipt policy maximum limit' },
  { question: 'Can an Admin approve expenses?', answer: 'Expense approval actions are assigned to the Manager role. Admins can review organization reports but do not approve or reject expenses.', audience: ['ADMIN'], keywords: 'admin approval manager roles' }
];

const roleTitles = { ADMIN: 'Admin Help Center', MANAGER: 'Manager Help Center', USER: 'Employee Help Center' };

export function HelpCenterPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.role || 'GUEST';
  const [faqSearch, setFaqSearch] = useState('');
  const visibleGuides = guides.filter((guide) => guide.audience.includes(role));
  const visibleFaqs = useMemo(() => {
    const term = faqSearch.trim().toLocaleLowerCase();
    return faqs.filter((faq) => faq.audience.includes(role) && (!term
      || `${faq.question} ${faq.answer} ${faq.keywords}`.toLocaleLowerCase().includes(term)));
  }, [faqSearch, role]);

  return <div className="space-y-7">
    <PageHeader eyebrow="Help and guidance" title={roleTitles[role] || 'Help Center'} description="Step-by-step guides and answers for the tools in your FinTrack workspace." />

    <Card className="overflow-hidden border-0 bg-gradient-to-br from-brand-950 to-brand-800 p-5 text-white shadow-soft sm:p-7">
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/10 text-teal-200"><Icon name="help" size={24}/></span>
        <div><p className="text-lg font-bold">How can we help?</p><p className="mt-1 max-w-2xl text-sm leading-6 text-blue-100">Browse the guides for your role or search common questions below. This Help Center contains product guidance; it does not submit support tickets.</p></div>
      </div>
    </Card>

    <div className="grid gap-7 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="h-fit rounded-2xl border border-line bg-white p-4 lg:sticky lg:top-24">
        <p className="px-2 text-[10px] font-bold uppercase tracking-[0.15em] text-muted">Topics</p>
        <nav aria-label="Help topics" className="mt-2 flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
          {visibleGuides.map((guide) => <a key={guide.id} href={`#${guide.id}`} className="flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 lg:w-full">
            <Icon name={guide.icon} size={15}/><span>{guide.title}</span>
          </a>)}
          <a href="#faqs" className="flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 lg:w-full">
            <Icon name="help" size={15}/><span>FAQs</span>
          </a>
        </nav>
      </aside>

      <div className="min-w-0 space-y-8">
        <section aria-labelledby="guide-heading">
          <div className="mb-4"><h2 id="guide-heading" className="text-base font-bold text-ink">Guides</h2><p className="mt-1 text-xs text-muted">Choose a topic to see the steps for your role.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            {visibleGuides.map((guide) => {
              const steps = Array.isArray(guide.steps) ? guide.steps : guide.steps[role] || guide.steps.GUEST;
              return <Card key={guide.id} id={guide.id} className="scroll-mt-24 p-5">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-800"><Icon name={guide.icon} size={18}/></span>
                  <div className="min-w-0"><h3 className="text-sm font-bold text-ink">{guide.title}</h3><p className="mt-1 text-xs leading-5 text-muted">{guide.description}</p></div>
                </div>
                <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-xs leading-5 text-slate-600">
                  {steps.map((step, index) => <li key={`${guide.id}-${index}`} className="pl-1">{step}</li>)}
                </ol>
                {guide.href && <Link to={guide.href} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-brand-800 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">{guide.linkLabel}<Icon name="arrowUp" size={14} className="rotate-45"/></Link>}
              </Card>;
            })}
          </div>
        </section>

        <section id="faqs" className="scroll-mt-24" aria-labelledby="faq-heading">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div><h2 id="faq-heading" className="text-base font-bold text-ink">Frequently asked questions</h2><p className="mt-1 text-xs text-muted">Search answers available for your role.</p></div>
            <SearchInput label="Search FAQs" name="help-faq-search" placeholder="Search a question" value={faqSearch} onChange={(event) => setFaqSearch(event.target.value)} className="w-full sm:max-w-xs" />
          </div>
          {visibleFaqs.length
            ? <div className="divide-y divide-line rounded-2xl border border-line bg-white px-4 sm:px-5">
              {visibleFaqs.map((faq) => <details key={faq.question} className="group py-4">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-ink marker:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-slate-50 text-muted transition-transform group-open:rotate-45"><Icon name="plus" size={15}/></span>
                </summary>
                <p className="max-w-3xl pb-1 pr-10 pt-2 text-xs leading-6 text-slate-600">{faq.answer}</p>
              </details>)}
            </div>
            : <Card><EmptyState title="No matching FAQs" description="Try a different search term, or clear your search to browse all questions for your role." icon="search" action={<Button variant="secondary" size="sm" onClick={() => setFaqSearch('')}>Clear search</Button>} /></Card>}
        </section>
      </div>
    </div>
  </div>;
}
