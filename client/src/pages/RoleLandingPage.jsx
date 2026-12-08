import { Badge } from '../components/ui/Badge.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';

export function RoleLandingPage({ title, description, icon = 'grid', modules = [] }) {
  return (
    <div className="space-y-7">
      <PageHeader eyebrow="Phase 6 · Workspace" title={title} description={description} />
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 border-b border-line bg-gradient-to-r from-white to-blue-50/50 p-5 sm:flex-row sm:items-center sm:p-7">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-800 text-white"><Icon name={icon} size={23}/></span>
          <div className="flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-bold text-ink">Your workspace is ready</h2><Badge tone="info">Dashboard preview</Badge></div><p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">This is a role-specific placeholder. Full dashboard data and workflows will be added in Phase 7.</p></div>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
          {modules.map((module) => <div key={module.title} className="flex min-h-24 items-start gap-3 rounded-xl border border-line bg-white p-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-50 text-brand-700"><Icon name={module.icon} size={18}/></span><div><p className="text-sm font-semibold text-ink">{module.title}</p><p className="mt-1 text-xs leading-5 text-muted">{module.description}</p></div></div>)}
        </div>
      </Card>
    </div>
  );
}
