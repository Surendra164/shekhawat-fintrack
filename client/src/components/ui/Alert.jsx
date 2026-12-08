import { Icon } from './Icon.jsx';

const tones = {
  info: 'border-brand-600/15 bg-blue-50 text-brand-800',
  success: 'border-success/20 bg-success-soft text-success',
  warning: 'border-warning/20 bg-warning-soft text-warning',
  danger: 'border-danger/20 bg-danger-soft text-danger'
};

export function Alert({ title, children, tone = 'info', onDismiss, className = '' }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`flex gap-3 rounded-xl border px-4 py-3.5 ${tones[tone]} ${className}`}>
      <Icon name={tone === 'success' ? 'check' : tone === 'warning' || tone === 'danger' ? 'help' : 'bell'} size={18} className="mt-0.5 shrink-0"/>
      <div className="min-w-0 flex-1 text-sm leading-5">{title && <p className="font-semibold">{title}</p>}{children && <div className={title ? 'mt-1 text-xs leading-5 opacity-90' : ''}>{children}</div>}</div>
      {onDismiss && <button type="button" aria-label="Dismiss notification" onClick={onDismiss} className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-black/5"><Icon name="close" size={15}/></button>}
    </div>
  );
}
