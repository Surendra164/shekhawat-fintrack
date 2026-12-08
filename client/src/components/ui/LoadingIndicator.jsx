export function LoadingIndicator({ label = 'Loading', className = '' }) {
  return (
    <div role="status" className={`flex items-center gap-3 text-sm font-medium text-muted ${className}`}>
      <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-accent-600" />
      <span>{label}</span>
    </div>
  );
}
