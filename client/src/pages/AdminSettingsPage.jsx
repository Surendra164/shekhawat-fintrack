import { useEffect, useState } from 'react';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input, Select } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { getOrganizationSettings, updateOrganizationSettings } from '../services/organizationSettingsService.js';

const MAX_AMOUNT = 10_000_000;
const monthOptions = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  .map((label, index) => ({ value: String(index + 1), label }));
const DEFAULTS = {
  companyDetails: { companyName: '', contactEmail: '', contactPhone: '' },
  expenseSubmission: { enabled: true, maxAmount: String(MAX_AMOUNT) },
  receiptRequirements: { requiredForAll: false, requiredAboveAmount: '' },
  financialYear: { startMonth: '4' }
};

function toForm(settings) {
  return {
    companyDetails: {
      companyName: settings.companyDetails?.companyName ?? '',
      contactEmail: settings.companyDetails?.contactEmail ?? '',
      contactPhone: settings.companyDetails?.contactPhone ?? ''
    },
    expenseSubmission: {
      enabled: settings.expenseSubmission?.enabled ?? true,
      maxAmount: String(settings.expenseSubmission?.maxAmount ?? MAX_AMOUNT)
    },
    receiptRequirements: {
      requiredForAll: settings.receiptRequirements?.requiredForAll ?? false,
      requiredAboveAmount: settings.receiptRequirements?.requiredAboveAmount == null ? '' : String(settings.receiptRequirements.requiredAboveAmount)
    },
    financialYear: { startMonth: String(settings.financialYear?.startMonth ?? 4) }
  };
}

function validate(form, baseline) {
  const errors = {};
  const name = form.companyDetails.companyName.trim();
  if ((name !== baseline?.companyDetails.companyName || name) && (name.length < 2 || name.length > 160)) errors['companyDetails.companyName'] = 'Company name must be 2 to 160 characters.';
  const email = form.companyDetails.contactEmail.trim();
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) errors['companyDetails.contactEmail'] = 'Enter a valid contact email address.';
  const phone = form.companyDetails.contactPhone.trim();
  const digits = phone.replace(/\D/g, '');
  if (phone && (!/^[+\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15 || phone.length > 30)) errors['companyDetails.contactPhone'] = 'Enter a phone number containing 7 to 15 digits.';
  const max = Number(form.expenseSubmission.maxAmount);
  if (!form.expenseSubmission.maxAmount || !Number.isFinite(max) || max <= 0 || max > MAX_AMOUNT) errors['expenseSubmission.maxAmount'] = `Enter an amount greater than 0 and no more than ${MAX_AMOUNT.toLocaleString()}.`;
  const thresholdText = form.receiptRequirements.requiredAboveAmount.trim();
  const threshold = thresholdText ? Number(thresholdText) : null;
  if (thresholdText && (!Number.isFinite(threshold) || threshold <= 0 || threshold > MAX_AMOUNT)) errors['receiptRequirements.requiredAboveAmount'] = `Enter an amount greater than 0 and no more than ${MAX_AMOUNT.toLocaleString()}.`;
  else if (threshold !== null && Number.isFinite(max) && threshold > max) errors['receiptRequirements.requiredAboveAmount'] = 'Receipt threshold cannot exceed the maximum permitted expense amount.';
  const month = Number(form.financialYear.startMonth);
  if (!Number.isInteger(month) || month < 1 || month > 12) errors['financialYear.startMonth'] = 'Choose a valid financial year start month.';
  return errors;
}

function CheckSetting({ name, checked, onChange, title, description }) {
  return <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4">
    <input className="mt-1 size-4 accent-brand-800" type="checkbox" name={name} checked={checked} onChange={onChange} />
    <span><span className="block text-sm font-semibold text-ink">{title}</span><span className="mt-1 block text-xs leading-5 text-muted">{description}</span></span>
  </label>;
}

export function AdminSettingsPage() {
  const [form, setForm] = useState(DEFAULTS);
  const [baseline, setBaseline] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [serverErrors, setServerErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const validationErrors = submitted ? validate(form, baseline) : {};

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const loaded = toForm(await getOrganizationSettings());
      setForm(loaded);
      setBaseline(loaded);
    }
    catch (error) { setLoadError(error?.apiError?.message || error?.message || 'Organization settings could not be loaded.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const setGroupField = (group, field, value) => {
    setForm((current) => ({ ...current, [group]: { ...current[group], [field]: value } }));
    setNotice(null);
  };
  const onSubmit = async (event) => {
    event.preventDefault();
    setSubmitted(true); setNotice(null); setServerErrors({});
    if (Object.keys(validate(form, baseline)).length) return;
    const payload = {};
    const changed = (group) => Object.fromEntries(Object.entries(form[group]).filter(([key, value]) => value !== baseline[group][key]));
    const companyChanges = changed('companyDetails');
    if (companyChanges.companyName !== undefined) companyChanges.companyName = companyChanges.companyName.trim();
    if (companyChanges.contactEmail !== undefined) companyChanges.contactEmail = companyChanges.contactEmail.trim() || null;
    if (companyChanges.contactPhone !== undefined) companyChanges.contactPhone = companyChanges.contactPhone.trim() || null;
    if (Object.keys(companyChanges).length) payload.companyDetails = companyChanges;
    const submissionChanges = changed('expenseSubmission');
    if (submissionChanges.maxAmount !== undefined) submissionChanges.maxAmount = Number(submissionChanges.maxAmount);
    if (Object.keys(submissionChanges).length) payload.expenseSubmission = submissionChanges;
    const receiptChanges = changed('receiptRequirements');
    if (receiptChanges.requiredAboveAmount !== undefined) receiptChanges.requiredAboveAmount = receiptChanges.requiredAboveAmount.trim() ? Number(receiptChanges.requiredAboveAmount) : null;
    if (Object.keys(receiptChanges).length) payload.receiptRequirements = receiptChanges;
    const yearChanges = changed('financialYear');
    if (yearChanges.startMonth !== undefined) yearChanges.startMonth = Number(yearChanges.startMonth);
    if (Object.keys(yearChanges).length) payload.financialYear = yearChanges;
    setSaving(true);
    try {
      const saved = toForm(await updateOrganizationSettings(payload));
      setForm(saved);
      setBaseline(saved);
      setNotice({ tone: 'success', message: 'Organization settings saved.' }); setSubmitted(false);
    } catch (error) {
      setServerErrors(error?.apiError?.fieldErrors || {});
      setNotice({ tone: 'danger', message: error?.apiError?.message || error?.message || 'Settings could not be saved.' });
    } finally { setSaving(false); }
  };
  const fieldError = (path) => validationErrors[path] || serverErrors[path];
  const hasChanges = JSON.stringify(form) !== JSON.stringify(baseline);

  return <div className="space-y-7">
    <PageHeader eyebrow="Administration" title="Organization settings" description="Manage company details and the policies that apply to expense submissions." />
    {notice && <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.message}</Alert>}
    {loading ? <Card className="p-6"><div className="flex items-center gap-3 text-sm text-muted" role="status"><span className="size-4 animate-spin rounded-full border-2 border-brand-800/25 border-t-brand-800" />Loading organization settings…</div></Card>
      : loadError ? <Card className="space-y-4 p-6"><Alert tone="danger" title="Settings could not be loaded">{loadError}</Alert><Button variant="secondary" onClick={load}>Retry</Button></Card>
        : <form onSubmit={onSubmit} noValidate className="space-y-5">
          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-bold text-ink">Company details</h2><p className="mb-5 mt-1 text-xs text-muted">Contact information shown as your organization profile.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Company name" name="companyName" required maxLength={160} value={form.companyDetails.companyName} onChange={(e) => setGroupField('companyDetails', 'companyName', e.target.value)} error={fieldError('companyDetails.companyName')} />
              <Input label="Contact email" name="contactEmail" type="email" maxLength={254} value={form.companyDetails.contactEmail} onChange={(e) => setGroupField('companyDetails', 'contactEmail', e.target.value)} error={fieldError('companyDetails.contactEmail')} />
              <Input label="Contact phone" name="contactPhone" type="tel" maxLength={30} value={form.companyDetails.contactPhone} onChange={(e) => setGroupField('companyDetails', 'contactPhone', e.target.value)} error={fieldError('companyDetails.contactPhone')} />
            </div>
          </Card>
          <Card className="space-y-5 p-5 sm:p-6">
            <div><h2 className="text-base font-bold text-ink">Expense submission</h2><p className="mt-1 text-xs text-muted">Control whether employees may submit expenses and set the maximum accepted amount.</p></div>
            <CheckSetting name="submissionsEnabled" checked={form.expenseSubmission.enabled} onChange={(e) => setGroupField('expenseSubmission', 'enabled', e.target.checked)} title="Allow expense submissions" description="When disabled, employees cannot submit new expenses." />
            <Input label="Maximum permitted expense amount" name="maxAmount" type="number" min="0.01" max={MAX_AMOUNT} step="0.01" required value={form.expenseSubmission.maxAmount} onChange={(e) => setGroupField('expenseSubmission', 'maxAmount', e.target.value)} error={fieldError('expenseSubmission.maxAmount')} hint={`Maximum allowed by the API: ${MAX_AMOUNT.toLocaleString()} stored amount units.`} />
          </Card>
          <Card className="space-y-5 p-5 sm:p-6">
            <div><h2 className="text-base font-bold text-ink">Receipt requirements</h2><p className="mt-1 text-xs text-muted">Set when an expense must include its bill image.</p></div>
            <CheckSetting name="receiptRequiredForAll" checked={form.receiptRequirements.requiredForAll} onChange={(e) => setGroupField('receiptRequirements', 'requiredForAll', e.target.checked)} title="Require a bill image for every expense" description="Submissions without an uploaded bill image will be rejected." />
            <Input label="Require a bill image above amount (optional)" name="requiredAboveAmount" type="number" min="0.01" max={MAX_AMOUNT} step="0.01" value={form.receiptRequirements.requiredAboveAmount} onChange={(e) => setGroupField('receiptRequirements', 'requiredAboveAmount', e.target.value)} error={fieldError('receiptRequirements.requiredAboveAmount')} hint="Leave blank to disable the amount threshold. The threshold cannot exceed the maximum expense amount." />
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-bold text-ink">Financial year</h2><p className="mb-5 mt-1 text-xs text-muted">Choose the month that starts the organization financial year. Defaults to April.</p>
            <Select label="Financial year start month" name="startMonth" value={form.financialYear.startMonth} onChange={(e) => setGroupField('financialYear', 'startMonth', e.target.value)} options={monthOptions} error={fieldError('financialYear.startMonth')} />
          </Card>
          <div className="flex justify-end"><Button type="submit" disabled={saving || !hasChanges} aria-busy={saving}>
            {saving && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />}
            {saving ? 'Saving…' : 'Save settings'}
          </Button></div>
        </form>}
  </div>;
}
