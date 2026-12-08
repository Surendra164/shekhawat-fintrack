const variants = {
  primary: 'bg-brand-800 text-white shadow-sm hover:bg-brand-900 focus-visible:outline-brand-600',
  secondary: 'border border-line bg-white text-ink hover:bg-slate-50',
  subtle: 'text-muted hover:bg-slate-100 hover:text-ink',
  danger: 'bg-danger text-white hover:bg-red-700'
};

export function Button({ children, variant = 'primary', size = 'md', className = '', icon: Icon, type = 'button', ...props }) {
  const sizes = {
    sm: 'min-h-10 gap-2 px-3 text-xs',
    md: 'min-h-11 gap-2.5 px-4 text-sm',
    icon: 'size-10 justify-center'
  };
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-xl font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={18} />}
      {children}
    </button>
  );
}
