import { Badge } from './Badge.jsx';

const roleTone = { ADMIN: 'info', MANAGER: 'warning', USER: 'neutral' };

export function RoleBadge({ role, className = '' }) {
  return <Badge tone={roleTone[role] || 'neutral'} className={className}>{role || 'Unknown role'}</Badge>;
}
