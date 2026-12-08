import { Button } from './Button.jsx';

export function FormActions({ onCancel, cancelLabel = 'Cancel', submitLabel = 'Save', isSubmitting = false, disabled = false, danger = false, className = '' }) {
  return (
    <div className={`flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end ${className}`}>
      {onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>{cancelLabel}</Button>}
      <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={disabled || isSubmitting} aria-busy={isSubmitting}>
        {isSubmitting && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white"/>}
        {isSubmitting ? 'Please wait...' : submitLabel}
      </Button>
    </div>
  );
}
