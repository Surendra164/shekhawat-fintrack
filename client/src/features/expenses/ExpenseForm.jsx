import { useEffect, useState } from 'react';
import { AmountInput } from '../../components/ui/AmountInput.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { DateInput } from '../../components/ui/DateInput.jsx';
import { FileUpload } from '../../components/ui/FileUpload.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { Textarea } from '../../components/ui/Textarea.jsx';
import { validateCalendarDate, validatePositiveAmount, validateRequired } from '../../utils/formValidation.js';

export const EXPENSE_CATEGORIES = [
  ['TRAVEL', 'Travel'], ['HOTEL', 'Hotel'], ['FOOD', 'Food'], ['TRANSPORT', 'Transport'],
  ['FUEL', 'Fuel'], ['COMMUNICATION', 'Communication'], ['OFFICE_SUPPLIES', 'Office Supplies'], ['OTHER', 'Other']
].map(([value, label]) => ({ value, label }));

export const PAYMENT_METHODS = [
  ['CASH', 'Cash'], ['UPI', 'UPI'], ['CREDIT_CARD', 'Credit Card'], ['DEBIT_CARD', 'Debit Card'],
  ['NET_BANKING', 'Net Banking'], ['OTHER', 'Other']
].map(([value, label]) => ({ value, label }));

const MAX_AMOUNT = 10_000_000;
const todayUtc = () => new Date().toISOString().slice(0, 10);
const defaultValues = {
  title: '', category: '', amount: '', expenseDate: '', description: '', vendor: '', paymentMethod: '', receiptNumber: ''
};

function getValues(expense) {
  if (!expense) return defaultValues;
  return {
    title: expense.title || '', category: expense.category || '', amount: String(expense.amount ?? ''),
    expenseDate: expense.expenseDate ? new Date(expense.expenseDate).toISOString().slice(0, 10) : '',
    description: expense.description || '', vendor: expense.vendor || '', paymentMethod: expense.paymentMethod || '',
    receiptNumber: expense.receiptNumber || ''
  };
}

function validate(values) {
  const errors = {};
  errors.title = validateRequired(values.title, 'Expense title');
  if (values.title.trim() && values.title.trim().length < 2) errors.title = 'Title must contain at least 2 characters.';
  if (values.title.length > 160) errors.title = 'Title must be 160 characters or fewer.';
  errors.category = validateRequired(values.category, 'Category');
  errors.amount = validatePositiveAmount(values.amount);
  if (!errors.amount && Number(values.amount) > MAX_AMOUNT) errors.amount = `Amount cannot exceed ${MAX_AMOUNT.toLocaleString('en-IN')}.`;
  errors.expenseDate = validateCalendarDate(values.expenseDate);
  if (!errors.expenseDate && values.expenseDate > todayUtc()) errors.expenseDate = 'Expense date cannot be in the future.';
  errors.paymentMethod = validateRequired(values.paymentMethod, 'Payment method');
  if (values.description.length > 1000) errors.description = 'Description must be 1000 characters or fewer.';
  if (values.vendor.length > 160) errors.vendor = 'Vendor must be 160 characters or fewer.';
  if (values.receiptNumber.length > 120) errors.receiptNumber = 'Receipt number must be 120 characters or fewer.';
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}

export function ExpenseForm({ expense, onSubmit, onCancel, submitLabel = 'Submit Expense' }) {
  const [values, setValues] = useState(() => getValues(expense));
  const [file, setFile] = useState(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!file) { setPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const setField = (event) => {
    const { name, value } = event.target;
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: '' }));
    setFormError('');
  };

  const handleFileChange = (nextFile, fileError) => {
    setFile(nextFile);
    setPreviewError(fileError || (nextFile?.size === 0 ? 'Selected image is empty.' : ''));
    if (nextFile) setRemoveExistingImage(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validate(values);
    setErrors(validationErrors);
    setFormError('');
    if (Object.keys(validationErrors).length || previewError) return;

    const payload = {
      title: values.title.trim(), category: values.category, amount: Number(values.amount), expenseDate: values.expenseDate,
      paymentMethod: values.paymentMethod, description: values.description.trim(), vendor: values.vendor.trim(),
      receiptNumber: values.receiptNumber.trim()
    };
    if (expense && removeExistingImage && !file) payload.removeBillImage = true;

    setIsSubmitting(true);
    try {
      await onSubmit(payload, file);
    } catch (error) {
      setErrors((previous) => ({ ...previous, ...(error.apiError?.fieldErrors || {}) }));
      const message = error.apiError?.status === 413
        ? 'The bill image is too large. Choose an image up to 5 MB.'
        : error.apiError?.message || error.message || 'Unable to save this expense. Please try again.';
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const existingImage = expense?.billImage?.secureUrl && !removeExistingImage && !file;

  return <form onSubmit={handleSubmit} noValidate className="space-y-6">
    {formError && <Alert tone="danger" title="Expense could not be saved">{formError}</Alert>}

    <section><div className="mb-4"><h2 className="text-sm font-semibold text-ink">Expense information</h2><p className="mt-1 text-xs text-muted">Enter the details shown on your receipt.</p></div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Input name="title" label="Expense title" placeholder="e.g. Taxi to client meeting" required maxLength={160} value={values.title} onChange={setField} error={errors.title}/>
      <Select name="category" label="Category" required value={values.category} onChange={setField} error={errors.category} options={[{ value: '', label: 'Select a category' }, ...EXPENSE_CATEGORIES]}/>
      <AmountInput name="amount" label="Amount" min="0.01" max={MAX_AMOUNT} step="0.01" placeholder="0.00" required value={values.amount} onChange={setField} error={errors.amount} hint={`Enter an amount up to ${MAX_AMOUNT.toLocaleString('en-IN')}.`}/>
      <DateInput name="expenseDate" label="Expense date" required max={todayUtc()} value={values.expenseDate} onChange={setField} error={errors.expenseDate}/>
      <Select name="paymentMethod" label="Payment method" required value={values.paymentMethod} onChange={setField} error={errors.paymentMethod} options={[{ value: '', label: 'Select a payment method' }, ...PAYMENT_METHODS]}/>
      <Input name="vendor" label="Vendor (optional)" placeholder="Merchant or supplier" maxLength={160} value={values.vendor} onChange={setField} error={errors.vendor}/>
      <Input name="receiptNumber" label="Receipt number (optional)" placeholder="Enter the receipt number" maxLength={120} value={values.receiptNumber} onChange={setField} error={errors.receiptNumber}/>
      <div className="sm:col-span-2"><Textarea name="description" label="Description (optional)" placeholder="Add context for this expense" maxLength={1000} value={values.description} onChange={setField} error={errors.description}/></div>
    </div></section>

    <section><div className="mb-4"><h2 className="text-sm font-semibold text-ink">Receipt image</h2><p className="mt-1 text-xs text-muted">Optional. JPEG, PNG or WebP, up to 5 MB.</p></div>
      {existingImage && <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-slate-50 p-3"><img src={expense.billImage.secureUrl} alt="Current bill receipt" className="size-20 rounded-lg border border-line bg-white object-cover"/><div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-700">Current receipt image</p><a href={expense.billImage.secureUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-semibold text-brand-700 hover:underline">Open image</a></div><Button type="button" variant="secondary" size="sm" onClick={() => setRemoveExistingImage(true)}>Remove image</Button></div>}
      {removeExistingImage && !file && <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-warning/20 bg-warning-soft px-4 py-3 text-xs text-warning"><span>Current image will be removed when you save.</span><Button type="button" variant="secondary" size="sm" onClick={() => setRemoveExistingImage(false)}>Undo</Button></div>}
      <FileUpload name="billImage" label={expense ? 'Add or replace bill image' : 'Bill image (optional)'} file={file} onFileChange={handleFileChange} error={previewError}/>
      {previewUrl && <div className="mt-4 flex items-center gap-3"><img src={previewUrl} alt="Selected bill image preview" className="size-24 rounded-xl border border-line object-cover"/><p className="text-xs text-muted">Preview of the image to upload</p></div>}
    </section>

    <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">{onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>}<Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting ? 'Saving expense…' : submitLabel}</Button></div>
  </form>;
}
