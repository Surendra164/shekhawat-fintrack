const tones = {
  neutral: 'bg-slate-100 text-slate-600',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-blue-50 text-brand-700'
};

export function Badge({ children, tone = 'neutral', dot = false, className = '' }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none ${tones[tone]} ${className}`}>
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className = '' }) {
  const config = {
    APPROVED: ['Approved', 'success'],
    PENDING: ['Pending', 'warning'],
    REJECTED: ['Rejected', 'danger']
  }[status] || [status, 'neutral'];
  return <Badge tone={config[1]} dot className={className}>{config[0]}</Badge>;
}
