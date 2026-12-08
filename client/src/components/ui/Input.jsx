import { Icon } from './Icon.jsx';
import { FormField } from './FormField.jsx';

const fieldClass = 'min-h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 disabled:bg-slate-50';

export function Input({ label, hint, error, leading, trailing, className = '', inputClassName = '', id, name, required = false, ...props }) {
  const controlId = id || name;
  return (
    <FormField id={controlId} label={label} hint={hint} error={error} required={required} className={className}>
      {(fieldProps) => <span className="relative block">
        {leading && <span aria-hidden="true" className="absolute inset-y-0 left-3 flex items-center text-muted">{leading}</span>}
        <input id={fieldProps.id} name={name} required={required} aria-invalid={fieldProps['aria-invalid']} aria-describedby={fieldProps['aria-describedby']} className={`${fieldClass} ${leading ? 'pl-10' : ''} ${inputClassName}`} {...props} />
        {trailing && <span className="absolute inset-y-0 right-2 flex items-center">{trailing}</span>}
      </span>}
    </FormField>
  );
}

export function Select({ label, hint, error, options = [], className = '', inputClassName = '', id, name, required = false, ...props }) {
  const controlId = id || name;
  return (
    <FormField id={controlId} label={label} hint={hint} error={error} required={required} className={className}>
      {(fieldProps) => <span className="relative block">
        <select id={fieldProps.id} name={name} required={required} aria-invalid={fieldProps['aria-invalid']} aria-describedby={fieldProps['aria-describedby']} className={`${fieldClass} appearance-none pr-10 ${inputClassName}`} {...props}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Icon name="chevron" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-slate-400" />
      </span>}
    </FormField>
  );
}
