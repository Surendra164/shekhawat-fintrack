export function FormError({ children, id, className = '' }) {
  if (!children) return null;
  return <p id={id} role="alert" className={`mt-1.5 text-xs leading-5 text-danger ${className}`}>{children}</p>;
}
