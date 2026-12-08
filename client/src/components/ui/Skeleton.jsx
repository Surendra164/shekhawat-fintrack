export function Skeleton({ className = '', shape = 'line' }) {
  const shapeClass = shape === 'circle' ? 'rounded-full' : shape === 'card' ? 'rounded-panel' : 'rounded-lg';
  return <span aria-hidden="true" className={`block animate-pulse bg-slate-200/80 ${shapeClass} ${className}`} />;
}
