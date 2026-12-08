import Expense from '../models/Expense.js';
import User from '../models/User.js';
import { ACCOUNT_STATUSES, ROLES } from '../constants/roles.js';
import { containsText } from '../utils/searchText.js';
import { httpError } from '../utils/httpError.js';

const ALL_TYPES = ['employees', 'expenses', 'reports'];
const ACTIVE_USER_FILTER = { status: ACCOUNT_STATUSES.ACTIVE, deletedAt: { $exists: false } };

const reportCatalog = {
  [ROLES.ADMIN]: [
    { id: 'expenses', title: 'Expense reports', keywords: ['expense', 'spending', 'transactions'], href: '/admin/reports' },
    { id: 'employees', title: 'Employee reports', keywords: ['employee', 'people', 'staff'], href: '/admin/reports/employees' },
    { id: 'departments', title: 'Department reports', keywords: ['department', 'team'], href: '/admin/reports/departments' },
    { id: 'periods', title: 'Monthly and yearly reports', keywords: ['monthly', 'yearly', 'period', 'month', 'year'], href: '/admin/reports/periods' },
    { id: 'financial-summary', title: 'Financial summary', keywords: ['financial', 'summary', 'totals'], href: '/admin/reports/financial-summary' }
  ],
  [ROLES.MANAGER]: [
    { id: 'expenses', title: 'Expense reports', keywords: ['expense', 'spending', 'transactions'], href: '/manager/reports' },
    { id: 'employees', title: 'Employee reports', keywords: ['employee', 'people', 'staff'], href: '/manager/reports/employees' },
    { id: 'departments', title: 'Department reports', keywords: ['department', 'team'], href: '/manager/reports/departments' },
    { id: 'periods', title: 'Monthly and yearly reports', keywords: ['monthly', 'yearly', 'period', 'month', 'year'], href: '/manager/reports/periods' },
    { id: 'financial-summary', title: 'Financial summary', keywords: ['financial', 'summary', 'totals'], href: '/manager/reports/financial-summary' }
  ],
  [ROLES.USER]: [
    { id: 'analytics', title: 'My expense analytics', keywords: ['expense', 'analytics', 'spending', 'personal'], href: '/employee/analytics' },
    { id: 'my-expenses', title: 'My expenses', keywords: ['expense', 'my expenses', 'transactions'], href: '/employee/expenses' }
  ]
};

function permittedTypes(role) {
  if (role === ROLES.ADMIN || role === ROLES.MANAGER) return ALL_TYPES;
  if (role === ROLES.USER) return ['expenses', 'reports'];
  throw httpError(403, 'You do not have permission to use global search.');
}

function toEmployeeResult(user, role) {
  const id = user._id.toString();
  const isAdmin = role === ROLES.ADMIN;
  return {
    type: 'employee',
    id,
    title: user.fullName,
    description: [user.department, user.designation, isAdmin ? user.role : null].filter(Boolean).join(' · '),
    href: isAdmin || !user.employeeId
      ? (isAdmin ? '/admin/employees' : '/manager/reports/employees')
      : `/manager/reports/employees?employeeId=${encodeURIComponent(user.employeeId)}`
  };
}

function toExpenseResult(expense, role) {
  const id = expense._id.toString();
  let href = '/admin/reports';
  if (role === ROLES.USER) href = `/employee/expenses/${id}`;
  if (role === ROLES.MANAGER) href = `/manager/review-queue/${id}`;
  const date = expense.expenseDate
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(expense.expenseDate)
    : '';
  return {
    type: 'expense',
    id,
    title: expense.title,
    description: [expense.category, date, expense.status].filter(Boolean).join(' · '),
    href
  };
}

function matchingReports(role, query, limit) {
  const matcher = new RegExp(containsText(query).$regex, 'i');
  const matches = reportCatalog[role].filter((report) =>
    matcher.test(report.title) || report.keywords.some((keyword) => matcher.test(keyword))
  );
  return {
    items: matches.slice(0, limit).map(({ id, title, href }) => ({
      type: 'report', id, title, description: 'Report', href
    })),
    hasMore: matches.length > limit
  };
}

async function searchEmployees(role, query, limit) {
  const isAdmin = role === ROLES.ADMIN;
  const match = containsText(query);
  const filter = {
    ...ACTIVE_USER_FILTER,
    role: isAdmin ? { $in: [ROLES.USER, ROLES.MANAGER] } : ROLES.USER,
    $or: isAdmin
      ? [{ fullName: match }, { email: match }, { department: match }, { employeeId: match }]
      : [{ fullName: match }, { department: match }, { designation: match }, { employeeId: match }]
  };
  const projection = isAdmin
    ? '_id fullName department designation role'
    : '_id fullName employeeId department designation';
  const records = await User.find(filter)
    .select(projection)
    .sort({ fullName: 1, _id: 1 })
    .limit(limit + 1)
    .lean();
  return {
    items: records.slice(0, limit).map((user) => toEmployeeResult(user, role)),
    hasMore: records.length > limit
  };
}

async function searchExpenses(role, userId, query, limit) {
  const match = containsText(query);
  const filter = {
    ...(role === ROLES.USER ? { user: userId } : {}),
    $or: [{ title: match }, { vendor: match }]
  };
  const records = await Expense.find(filter)
    .select('_id title category expenseDate status')
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  return {
    items: records.slice(0, limit).map((expense) => toExpenseResult(expense, role)),
    hasMore: records.length > limit
  };
}

function emptyGroup() {
  return { items: [], hasMore: false };
}

export async function globalSearch(user, query) {
  const allowedTypes = permittedTypes(user.role);
  const selectedTypes = query.types
    ? query.types.filter((type) => allowedTypes.includes(type))
    : allowedTypes;
  const groups = { employees: emptyGroup(), expenses: emptyGroup(), reports: emptyGroup() };
  const tasks = [];

  if (selectedTypes.includes('employees')) {
    tasks.push(searchEmployees(user.role, query.q, query.limit).then((result) => { groups.employees = result; }));
  }
  if (selectedTypes.includes('expenses')) {
    tasks.push(searchExpenses(user.role, user.id, query.q, query.limit).then((result) => { groups.expenses = result; }));
  }
  if (selectedTypes.includes('reports')) {
    groups.reports = matchingReports(user.role, query.q, query.limit);
  }

  await Promise.all(tasks);
  return { query: query.q, groups };
}
