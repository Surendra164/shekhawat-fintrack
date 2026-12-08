export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  USER: 'USER'
});

export const ROLE_LANDING_PATHS = Object.freeze({
  [ROLES.ADMIN]: '/admin/dashboard',
  [ROLES.MANAGER]: '/manager/dashboard',
  [ROLES.USER]: '/employee/dashboard'
});

export const ROLE_NAVIGATION = Object.freeze({
  [ROLES.ADMIN]: [
    { section: 'Administration', items: [
      { label: 'Dashboard', to: '/admin/dashboard', icon: 'grid' },
      { label: 'Employees', to: '/admin/employees', icon: 'users' },
      { label: 'Expense reports', to: '/admin/reports', icon: 'chart' },
      { label: 'Employee reports', to: '/admin/reports/employees', icon: 'users' },
      { label: 'Department reports', to: '/admin/reports/departments', icon: 'chart' },
      { label: 'Monthly / yearly', to: '/admin/reports/periods', icon: 'chart' },
      { label: 'Financial summary', to: '/admin/reports/financial-summary', icon: 'wallet' },
      { label: 'AI expense estimator', to: '/employee/ai-expense-estimator', icon: 'chart' },
      { label: 'AI expense insights', to: '/employee/ai-expense-insights', icon: 'chart' },
      { label: 'Manager AI summary', to: '/admin/ai-summary', icon: 'chart' }
    ] },
    { section: 'Workspace', items: [{ label: 'Settings', to: '/admin/settings', icon: 'settings' }] }
  ],
  [ROLES.MANAGER]: [
    { section: 'Team workspace', items: [
      { label: 'Dashboard', to: '/manager/dashboard', icon: 'grid' },
      { label: 'Review queue', to: '/manager/review-queue', icon: 'receipt' },
      { label: 'Expense reports', to: '/manager/reports', icon: 'chart' },
      { label: 'Employee reports', to: '/manager/reports/employees', icon: 'users' },
      { label: 'Department reports', to: '/manager/reports/departments', icon: 'chart' },
      { label: 'Monthly / yearly', to: '/manager/reports/periods', icon: 'chart' },
      { label: 'Financial summary', to: '/manager/reports/financial-summary', icon: 'wallet' },
      { label: 'AI expense estimator', to: '/employee/ai-expense-estimator', icon: 'chart' },
      { label: 'AI expense insights', to: '/employee/ai-expense-insights', icon: 'chart' },
      { label: 'Manager AI summary', to: '/manager/ai-summary', icon: 'chart' }
    ] }
  ],
  [ROLES.USER]: [
    { section: 'My workspace', items: [
      { label: 'Dashboard', to: '/employee/dashboard', icon: 'grid' },
      { label: 'Expense analytics', to: '/employee/analytics', icon: 'chart' },
      { label: 'Submit expense', to: '/employee/expenses/new', icon: 'plus' },
      { label: 'My expenses', to: '/employee/expenses', icon: 'receipt' },
      { label: 'Review status', to: '/employee/review-status', icon: 'clock' },
      { label: 'AI expense estimator', to: '/employee/ai-expense-estimator', icon: 'chart' },
      { label: 'AI expense insights', to: '/employee/ai-expense-insights', icon: 'chart' }
    ] }
  ]
});

const rolePaths = Object.freeze({
  [ROLES.ADMIN]: ['/admin/dashboard', '/admin/employees', '/admin/reports', '/admin/reports/employees', '/admin/reports/departments', '/admin/reports/periods', '/admin/reports/financial-summary', '/admin/settings', '/admin/ai-summary', '/employee/ai-expense-estimator', '/employee/ai-expense-insights'],
  [ROLES.MANAGER]: ['/manager/dashboard', '/manager/review-queue', '/manager/reports', '/manager/reports/employees', '/manager/reports/departments', '/manager/reports/periods', '/manager/reports/financial-summary', '/manager/ai-summary', '/employee/ai-expense-estimator', '/employee/ai-expense-insights'],
  [ROLES.USER]: ['/employee/dashboard', '/employee/analytics', '/employee/expenses/new', '/employee/expenses', '/employee/review-status', '/employee/ai-expense-estimator', '/employee/ai-expense-insights']
});

const legacyDestinations = Object.freeze({
  '/expenses': {
    [ROLES.ADMIN]: '/admin/dashboard',
    [ROLES.MANAGER]: '/manager/review-queue',
    [ROLES.USER]: '/employee/expenses'
  },
  '/reports': {
    [ROLES.ADMIN]: '/admin/reports',
    [ROLES.MANAGER]: '/manager/reports'
  },
  '/employees': { [ROLES.ADMIN]: '/admin/employees' },
  '/settings': { [ROLES.ADMIN]: '/admin/settings' }
});

export function getRoleLandingPath(role) {
  return ROLE_LANDING_PATHS[role] || '/login';
}

export function roleCanAccessPath(role, pathname) {
  return Boolean(rolePaths[role]?.includes(pathname) || legacyDestinations[pathname]?.[role]);
}

export function getAuthorizedPostLoginPath(role, destination) {
  const fallback = getRoleLandingPath(role);
  if (!destination) return fallback;

  let pathname;
  let search = '';
  let hash = '';
  if (typeof destination === 'string') {
    if (!destination.startsWith('/') || destination.startsWith('//')) return fallback;
    const parsed = new URL(destination, 'https://fintrack.invalid');
    pathname = parsed.pathname;
    search = parsed.search;
    hash = parsed.hash;
  } else if (typeof destination.pathname === 'string') {
    pathname = destination.pathname;
    search = typeof destination.search === 'string' ? destination.search : '';
    hash = typeof destination.hash === 'string' ? destination.hash : '';
    if (!pathname.startsWith('/') || pathname.startsWith('//')) return fallback;
  } else {
    return fallback;
  }

  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  const target = legacyDestinations[path]?.[role] || (roleCanAccessPath(role, path) ? path : null);
  return target ? `${target}${search}${hash}` : fallback;
}
