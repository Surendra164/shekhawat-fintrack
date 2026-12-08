export function Card({ children, className = '', ...props }) {
  return (
    <section className={`rounded-panel border border-line bg-surface shadow-panel ${className}`} {...props}>
      {children}
    </section>
  );
}
