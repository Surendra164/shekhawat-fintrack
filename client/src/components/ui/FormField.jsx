import { cloneElement, isValidElement, useId } from 'react';
import { FormError } from './FormError.jsx';

export function FormField({ id, label, hint, error, required = false, className = '', children }) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  const controlProps = {
    id: controlId,
    required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy
  };
  const control = typeof children === 'function'
    ? children(controlProps)
    : isValidElement(children) ? cloneElement(children, controlProps) : children;

  return (
    <div className={`min-w-0 ${className}`}>
      {label && <label htmlFor={controlId} className="mb-2 block text-xs font-semibold text-slate-700">{label}{required && <span aria-hidden="true" className="ml-1 text-danger">*</span>}</label>}
      {control}
      {error && <FormError id={errorId}>{error}</FormError>}
      {!error && hint && <p id={hintId} className="mt-1.5 text-xs leading-5 text-muted">{hint}</p>}
    </div>
  );
}
