import { Card } from '../components/ui/Card.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';

export function ModulePlaceholderPage({ title }) {
  return (
    <div className="space-y-7">
      <PageHeader eyebrow="Workspace preview" title={title} description="This navigation destination is reserved for a future module." />
      <Card className="overflow-hidden">
        <div className="flex flex-col items-center px-6 py-16 text-center sm:py-20">
          <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-blue-50 text-brand-700"><Icon name="grid" size={24}/></span>
          <p className="text-base font-semibold text-ink">{title} will appear here</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted">The application shell and navigation are ready. Page functionality is intentionally outside this design-system step.</p>
        </div>
      </Card>
    </div>
  );
}
