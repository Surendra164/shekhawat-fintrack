import { FormField } from './FormField.jsx';

const textareaClass = 'min-h-28 w-full resize-y rounded-xl border border-line bg-white px-3.5 py-3 text-sm leading-6 text-ink outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 disabled:bg-slate-50';

export function Textarea({ id, name, label, hint, error, required = false, className = '', inputClassName = '', ...props }) {
  return (
    <FormField id={id || name} label={label} hint={hint} error={error} required={required} className={className}>
      {(fieldProps) => <textarea id={fieldProps.id} name={name} required={required} aria-invalid={fieldProps['aria-invalid']} aria-describedby={fieldProps['aria-describedby']} className={`${textareaClass} ${inputClassName}`} {...props} />}
    </FormField>
  );
}
