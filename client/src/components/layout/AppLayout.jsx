import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon.jsx';
import { Badge } from '../ui/Badge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_NAVIGATION } from '../../constants/roles.js';
import { NotificationCenter } from './NotificationCenter.jsx';
import { GlobalSearch } from './GlobalSearch.jsx';

const guestNavigation = [
  { section: 'Preview', items: [
    { label: 'Design system', to: '/design-preview', icon: 'grid' },
    { label: 'Sign in', to: '/login', icon: 'users' }
  ] }
];

const titles = {
  '/design-preview': 'Design preview',
  '/admin/dashboard': 'Admin dashboard',
  '/admin/employees': 'Employee management',
  '/admin/reports': 'Expense reports',
  '/admin/reports/employees': 'Employee reports',
  '/admin/reports/departments': 'Department reports',
  '/admin/reports/periods': 'Monthly and yearly reports',
  '/admin/reports/financial-summary': 'Financial summary',
  '/admin/settings': 'Organization settings',
  '/manager/dashboard': 'Manager dashboard',
  '/manager/review-queue': 'Review queue',
  '/manager/reports': 'Team reports',
  '/manager/reports/employees': 'Employee reports',
  '/manager/reports/departments': 'Department reports',
  '/manager/reports/periods': 'Monthly and yearly reports',
  '/manager/reports/financial-summary': 'Financial summary',
  '/employee/dashboard': 'My dashboard',
  '/employee/analytics': 'Expense analytics',
  '/employee/expenses/new': 'Submit expense',
  '/employee/expenses': 'My expenses',
  '/employee/review-status': 'Review status',
  '/employee/ai-expense-estimator': 'AI expense estimator',
  '/employee/ai-expense-insights': 'AI expense insights',
  '/manager/ai-summary': 'Manager AI summary',
  '/admin/ai-summary': 'Manager AI summary',
  '/expenses': 'Expenses',
  '/reports': 'Reports',
  '/employees': 'Employees',
  '/settings': 'Settings'
};

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-400/15 text-teal-300">
        <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 16.5 9.2 11l3.4 3.5L20 6.8"/><path d="M15.7 6.8H20v4.3"/><path d="M4 20h16"/>
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold tracking-tight text-white">Shekhawat FinTrack</span>
        <span className="mt-0.5 block truncate text-[10px] font-medium text-slate-400">Smarter Spending. Better Control.</span>
      </span>
    </div>
  );
}

function SidebarContents({ navigation, onNavigate, closeButtonRef }) {
  return (
    <>
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5"><BrandMark /><button ref={closeButtonRef} type="button" aria-label="Close navigation menu" onClick={onNavigate} className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 lg:hidden"><Icon name="close" size={18}/></button></div>
      <nav aria-label="Main navigation" className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
        {navigation.map((group) => (
          <div key={group.section}>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{group.section}</p>
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  end={item.to === '/design-preview'}
                  className={({ isActive }) => `group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${isActive ? 'bg-white/10 text-white shadow-sm' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'}`}
                >
                  {({ isActive }) => <>
                    <Icon name={item.icon} size={18} className={isActive ? 'text-teal-300' : 'text-slate-500 group-hover:text-slate-300'} />
                    <span className="flex-1">{item.label}</span>
                    {item.badge && <span className="rounded-md bg-white/5 px-1.5 py-1 text-[9px] font-semibold text-slate-500">{item.badge}</span>}
                  </>}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-4 pb-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <div className="mb-3 flex size-8 items-center justify-center rounded-lg bg-teal-300/10 text-teal-300"><Icon name="help" size={17} /></div>
          <p className="text-xs font-semibold text-slate-200">Need a hand?</p>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">Your finance workspace, made easier.</p>
          <NavLink to="/help" onClick={onNavigate} className="mt-3 inline-flex min-h-10 items-center gap-1 rounded-lg text-xs font-semibold text-teal-300 hover:text-teal-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300">Visit help center <span aria-hidden="true">↗</span></NavLink>
        </div>
      </div>
    </>
  );
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 64rem)').matches);
  const location = useLocation();
  const { currentUser, logout } = useAuth();
  const navigation = ROLE_NAVIGATION[currentUser?.role] || guestNavigation;
  const pageTitle = titles[location.pathname] || (location.pathname.startsWith('/manager/review-queue/') ? 'Expense review' : 'Workspace');
  const closeButtonRef = useRef(null);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 64rem)');
    const update = () => { setIsDesktop(media.matches); if (media.matches) setMobileOpen(false); };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!mobileOpen || isDesktop) return undefined;
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
      } else if (event.key === 'Tab') {
        const items = [...document.querySelectorAll('#mobile-navigation a[href], #mobile-navigation button:not([disabled])')];
        if (!items.length) return;
        if (!document.getElementById('mobile-navigation')?.contains(document.activeElement)) {
          event.preventDefault();
          items[0].focus();
        } else if (event.shiftKey && document.activeElement === items[0]) {
          event.preventDefault();
          items.at(-1).focus();
        } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
          event.preventDefault();
          items[0].focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [mobileOpen, isDesktop]);

  return (
    <div className="min-h-screen bg-workspace text-ink">
      {mobileOpen && <button type="button" aria-label="Close navigation menu" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-brand-950/55 backdrop-blur-[2px] lg:hidden" />}
      <aside id="mobile-navigation" role={mobileOpen && !isDesktop ? 'dialog' : undefined} aria-modal={mobileOpen && !isDesktop ? 'true' : undefined} aria-label={mobileOpen && !isDesktop ? 'Main navigation' : undefined} className={`fixed inset-y-0 left-0 z-50 flex w-[min(18rem,86vw)] flex-col bg-brand-950 transition-transform duration-200 lg:visible lg:translate-x-0 ${mobileOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
        <SidebarContents navigation={navigation} closeButtonRef={closeButtonRef} onNavigate={() => setMobileOpen(false)} />
      </aside>
      <div className="min-h-screen lg:pl-72">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-9">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" aria-label="Open navigation menu" aria-controls="mobile-navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-xl border border-line text-slate-600 hover:bg-slate-50 lg:hidden">
              <Icon name="menu" />
            </button>
            <div className="min-w-0">
              <div className="hidden items-center gap-2 text-[11px] text-muted sm:flex"><span>Workspace</span><Icon name="chevron" size={12}/><span className="font-medium text-slate-600">{pageTitle}</span></div>
              <p className="truncate text-sm font-semibold text-ink sm:mt-1">{pageTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-4">
            {currentUser && <GlobalSearch userKey={`${currentUser.id}:${currentUser.role}`} />}
            <NotificationCenter />
            <span aria-hidden="true" className="hidden h-8 w-px bg-line sm:block" />
            <div className="flex items-center gap-2.5">
              <div aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-brand-800">{currentUser?.fullName?.[0]?.toUpperCase() || 'P'}</div>
              <span className="sr-only">{currentUser ? `Signed in as ${currentUser.fullName}, ${currentUser.role}` : 'Preview profile, sample role Manager'}</span>
              <div className="hidden sm:block">
                <p className="max-w-36 truncate text-xs font-semibold text-ink">{currentUser?.fullName || 'Preview profile'}</p>
                <p className="mt-0.5 text-[10px] text-muted">{currentUser ? currentUser.role : 'Sample role: Manager'}</p>
              </div>
              {currentUser
                ? <button type="button" onClick={logout} aria-label="Log out" title="Log out" className="grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-brand-800"><Icon name="logout" size={18}/></button>
                : <Badge tone="info" className="hidden md:inline-flex">Preview</Badge>}
            </div>
          </div>
        </header>
        <main className="mx-auto min-w-0 w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-9 lg:py-9">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
