import { PageContainer } from '../components/layout/PageContainer.jsx';
import { PageTitle } from '../components/ui/PageTitle.jsx';

export function LandingPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-center text-white">
      <PageContainer>
        <p className="mb-4 text-sm font-semibold uppercase tracking-[0.24em] text-cyan-300">Expense management</p>
        <PageTitle>Shekhawat FinTrack</PageTitle>
        <p className="mt-4 text-lg text-slate-300">Smart Expense Management</p>
      </PageContainer>
    </main>
  );
}
