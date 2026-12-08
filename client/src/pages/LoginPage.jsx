import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getAuthorizedPostLoginPath } from '../constants/roles.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Input } from '../components/ui/Input.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';

function getLoginErrorMessage(error) {
  const status = error.response?.status;
  if (status === 401 && /\/auth\/me(?:\?|$)/.test(error.config?.url || '')) return 'We could not confirm your account. Please sign in again.';
  if (status === 401) return 'Email or password is incorrect. Check your details and try again.';
  if (status === 429) return 'There have been too many sign-in attempts. Please wait and try again.';
  if (!error.response) return 'We could not reach the sign-in service. Check your connection and try again.';
  if (status >= 500) return 'Sign-in is temporarily unavailable. Please try again in a moment.';
  if (status === 400 && Array.isArray(error.response.data?.data)) {
    return error.response.data.data.map((issue) => issue.message).filter(Boolean).join(' ') || 'Check the email and password fields and try again.';
  }
  return error.response?.data?.message || error.message || 'We could not sign you in. Please try again.';
}

function LoginBrand({ light = false }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`grid size-11 place-items-center rounded-xl ${light ? 'bg-teal-300/15 text-teal-300' : 'bg-brand-900 text-teal-300'}`}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 16.5 9.2 11l3.4 3.5L20 6.8"/><path d="M15.7 6.8H20v4.3"/><path d="M4 20h16"/>
        </svg>
      </span>
      <span>
        <span className={`block text-sm font-bold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Shekhawat FinTrack</span>
        <span className={`mt-0.5 block text-[10px] ${light ? 'text-slate-400' : 'text-muted'}`}>Smarter Spending. Better Control.</span>
      </span>
    </div>
  );
}

function LoginVisualPanel() {
  return (
    <aside className="relative hidden min-h-screen overflow-hidden bg-brand-950 px-12 py-10 text-white lg:flex lg:flex-col xl:px-16">
      <div className="absolute -right-28 top-32 size-[28rem] rounded-full border border-white/[0.06]" />
      <div className="absolute -right-12 top-48 size-[22rem] rounded-full border border-white/[0.07]" />
      <div className="absolute bottom-[-12rem] left-[-10rem] size-[30rem] rounded-full bg-brand-800/30 blur-3xl" />
      <div className="relative z-10"><LoginBrand light /></div>
      <div className="relative z-10 my-auto max-w-xl py-16">
        <Badge tone="info" className="border border-teal-300/20 bg-teal-300/10 text-teal-200">FINANCE WORKSPACE</Badge>
        <h1 className="mt-7 text-4xl font-bold leading-[1.12] tracking-tight xl:text-5xl">A clearer view of every rupee.</h1>
        <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">Bring expense submissions, reviews, and reporting together in one thoughtful workspace.</p>
        <div className="mt-10 grid max-w-md grid-cols-2 gap-3">
          {[
            ['01', 'Submit expenses with confidence'], ['02', 'Review with full context'], ['03', 'Understand team spending'], ['04', 'Keep work moving']
          ].map(([number, text]) => <div key={number} className="rounded-xl border border-white/10 bg-white/[0.035] p-3.5"><span className="text-[10px] font-bold tracking-widest text-teal-300">{number}</span><p className="mt-2 text-xs font-medium leading-5 text-slate-200">{text}</p></div>)}
        </div>
      </div>
      <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-[10px] text-slate-500"><span>Shekhawat FinTrack</span><span>Smarter Spending. Better Control.</span></div>
    </aside>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, currentUser, authStatus, isLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (authStatus === 'authenticated') {
    return <Navigate to={getAuthorizedPostLoginPath(currentUser?.role, location.state?.from)} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting || isLoading) return;
    const normalizedEmail = email.trim();
    const nextErrors = {};
    if (!normalizedEmail) nextErrors.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
    setFieldErrors(nextErrors);
    setAuthError('');
    if (Object.keys(nextErrors).length) return;

    setIsSubmitting(true);
    try {
      const user = await login({ email: normalizedEmail, password });
      setPassword('');
      navigate(getAuthorizedPostLoginPath(user.role, location.state?.from), { replace: true });
    } catch (error) {
      setAuthError(getLoginErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const busy = isSubmitting || isLoading;

  if (authStatus === 'loading') {
    return <main className="grid min-h-screen place-items-center bg-workspace px-5"><LoadingIndicator label="Checking your session…" /></main>;
  }

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,1.02fr)_minmax(420px,0.98fr)]">
      <LoginVisualPanel />
      <section className="flex min-h-screen flex-col px-5 py-6 sm:px-10 sm:py-9 lg:px-12 xl:px-20">
        <div className="lg:hidden"><LoginBrand /></div>
        <div className="flex flex-1 items-center justify-center py-10 lg:py-0">
          <div className="w-full max-w-[420px]">
            <div className="mb-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent-700">Your workspace</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-ink">Welcome back</h2>
              <p className="mt-2 text-sm leading-6 text-muted">Sign in with the account provided by your organization.</p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {authError && <div role="alert" className="flex gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3.5 text-sm leading-5 text-danger"><Icon name="help" size={18} className="mt-0.5 shrink-0"/><p>{authError}</p></div>}
              <Input
                id="login-email"
                name="email"
                type="email"
                label="Work email"
                placeholder="you@company.com"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                required
                value={email}
                error={fieldErrors.email}
                onChange={(event) => { setEmail(event.target.value); setFieldErrors((current) => ({ ...current, email: '' })); }}
              />
              <Input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                label="Password"
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                value={password}
                error={fieldErrors.password}
                inputClassName="pr-20"
                trailing={<button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-brand-700 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-600">{showPassword ? 'Hide' : 'Show'}</button>}
                onChange={(event) => { setPassword(event.target.value); setFieldErrors((current) => ({ ...current, password: '' })); }}
              />
              <Button type="submit" className="w-full" disabled={busy} aria-busy={busy}>
                {busy ? <><span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white"/>Signing in…</> : <>Sign in<Icon name="chevron" size={16}/></>}
              </Button>
            </form>

            <div className="mt-6 flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-brand-700 shadow-sm"><Icon name="help" size={16}/></span>
              <p className="text-xs leading-5 text-muted">Need access? Contact your organization administrator.</p>
            </div>
            <p className="mt-8 text-center text-[10px] text-slate-400">Your sign-in is protected by your organization’s account security.</p>
          </div>
        </div>
        <footer className="flex items-center justify-between border-t border-line pt-4 text-[10px] text-slate-400"><span>© 2026 Shekhawat FinTrack</span><span>Smarter Spending. Better Control.</span></footer>
      </section>
    </main>
  );
}
