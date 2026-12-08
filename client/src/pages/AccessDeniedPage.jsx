import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getRoleLandingPath } from '../constants/roles.js';
import { Icon } from '../components/ui/Icon.jsx';

export function AccessDeniedPage() {
  const { currentUser } = useAuth();
  const returnTo = currentUser ? getRoleLandingPath(currentUser.role) : '/login';
  return (
    <main className="grid min-h-screen place-items-center bg-workspace px-4 py-10 sm:px-6">
      <section className="w-full max-w-lg rounded-2xl border border-line bg-white p-7 text-center shadow-panel sm:p-10">
        <Link to="/design-preview" className="mx-auto mb-9 flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-offset-4">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-800 text-teal-300"><Icon name="chart" size={19}/></span>
          <span className="text-sm font-bold tracking-tight text-ink">Shekhawat FinTrack</span>
        </Link>
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-danger-soft text-danger"><Icon name="help" size={29}/></span>
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.16em] text-danger">403 - Access denied</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">You do not have access to this page</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-muted">Your account role does not have permission to view this area. If you think you need access, contact your organization administrator.</p>
        <Link to={returnTo} className="mt-7 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">Return to my dashboard<Icon name="chevron" size={16}/></Link>
      </section>
    </main>
  );
}
