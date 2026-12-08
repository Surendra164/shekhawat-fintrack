import { Icon } from './Icon.jsx';

export function EmptyState({ title = 'Nothing to show yet', description = 'New activity will appear here when it is available.', icon = 'receipt', action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500"><Icon name={icon} size={22} /></span>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
