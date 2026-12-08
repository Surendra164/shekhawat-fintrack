import { StatusBadge } from './Badge.jsx';

export function ExpenseStatusBadge({ status, className = '' }) {
  return <StatusBadge status={status} className={className} />;
}
