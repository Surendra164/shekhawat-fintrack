import { Button } from './Button.jsx';
import { Icon } from './Icon.jsx';
import { Modal } from './Modal.jsx';

export function ConfirmDialog({ open, onCancel, onConfirm, title = 'Are you sure?', description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', isLoading = false, danger = true }) {
  return (
    <Modal open={open} onClose={onCancel} title={title} description={description} size="sm">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-danger-soft text-danger' : 'bg-blue-50 text-brand-700'}`}><Icon name="help" size={20}/></span>
        <div className="min-w-0 flex-1">
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onCancel} disabled={isLoading}>{cancelLabel}</Button>
            <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={isLoading} aria-busy={isLoading}>
              {isLoading && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white"/>}
              {isLoading ? 'Please wait...' : confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
