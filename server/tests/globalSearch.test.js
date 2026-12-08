import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { authenticateToken } from '../src/middleware/authenticateToken.js';
import searchRoutes from '../src/routes/searchRoutes.js';
import { globalSearch } from '../src/services/searchService.js';
import { globalSearchQuerySchema } from '../src/validators/searchValidator.js';

const originals = { userFind: User.find, expenseFind: Expense.find };

afterEach(() => {
  User.find = originals.userFind;
  Expense.find = originals.expenseFind;
});

function findChain(records, onCall) {
  const chain = {
    select(fields) { if (onCall) onCall.fields = fields; return chain; },
    sort(sort) { if (onCall) onCall.sort = sort; return chain; },
    limit(limit) { if (onCall) onCall.limit = limit; return chain; },
    lean: async () => records
  };
  return chain;
}

function objectId(value) {
  return { toString: () => value };
}

function expense(id, title = 'Taxi to client') {
  return {
    _id: objectId(id), title, category: 'TRAVEL', expenseDate: new Date('2026-12-06T00:00:00Z'), status: 'PENDING',
    description: 'Private description must not leak', vendor: 'City Cabs', amount: 4321, managerComment: 'Private comment'
  };
}

test('global search query defaults, bounds, trims, and rejects missing, empty, malformed, or unknown inputs', () => {
  assert.deepEqual(globalSearchQuerySchema.parse({ q: '  taxi  ' }), { q: 'taxi', limit: 5 });
  assert.deepEqual(globalSearchQuerySchema.parse({ q: 'taxi', types: 'employees,expenses', limit: '10' }), {
    q: 'taxi', types: ['employees', 'expenses'], limit: 10
  });
  for (const query of [
    {}, { q: '' }, { q: 'x' }, { q: 'x'.repeat(101) }, { q: ['taxi'] }, { q: 'taxi', userId: 'other' },
    { q: 'taxi', types: '' }, { q: 'taxi', types: 'employees,employees' }, { q: 'taxi', types: 'unknown' },
    { q: 'taxi', limit: '0' }, { q: 'taxi', limit: '11' }, { q: 'taxi', limit: '1.5' }
  ]) assert.equal(globalSearchQuerySchema.safeParse(query).success, false, JSON.stringify(query));
});

test('global search route is GET-only and authenticates before validating and dispatching', () => {
  const routeLayer = searchRoutes.stack.find((layer) => layer.route?.path === '/');
  assert.ok(routeLayer);
  assert.deepEqual(Object.keys(routeLayer.route.methods), ['get']);
  assert.equal(routeLayer.route.stack[0].handle, authenticateToken);
  assert.equal(routeLayer.route.stack.length, 3);
});

test('Admin search covers active non-deleted employee accounts and organization expenses with safe projections', async () => {
  const userCall = {};
  const expenseCall = {};
  User.find = (filter) => { userCall.filter = filter; return findChain([{
    _id: objectId('user-1'), fullName: 'Taylor Admin', email: 'taylor@example.test', department: 'Finance',
    designation: 'Analyst', role: ROLES.USER, phoneNumber: 'private'
  }], userCall); };
  Expense.find = (filter) => { expenseCall.filter = filter; return findChain([expense('expense-1')], expenseCall); };

  const result = await globalSearch({ id: 'admin-id', role: ROLES.ADMIN }, { q: 'taxi', limit: 5 });
  assert.deepEqual(userCall.filter, {
    status: 'ACTIVE', deletedAt: { $exists: false }, role: { $in: [ROLES.USER, ROLES.MANAGER] },
    $or: [
      { fullName: { $regex: 'taxi', $options: 'i' } }, { email: { $regex: 'taxi', $options: 'i' } },
      { department: { $regex: 'taxi', $options: 'i' } }, { employeeId: { $regex: 'taxi', $options: 'i' } }
    ]
  });
  assert.deepEqual(expenseCall.filter, { $or: [{ title: { $regex: 'taxi', $options: 'i' } }, { vendor: { $regex: 'taxi', $options: 'i' } }] });
  assert.equal(userCall.fields, '_id fullName department designation role');
  assert.equal(expenseCall.fields, '_id title category expenseDate status');
  assert.equal(result.groups.employees.items[0].href, '/admin/employees');
  assert.equal(result.groups.expenses.items[0].href, '/admin/reports');
  const serialized = JSON.stringify(result);
  for (const field of ['email', 'phoneNumber', 'Private description', '4321', 'Private comment', 'vendor']) {
    assert.equal(serialized.includes(field), false);
  }
});

test('Manager employee search is limited to report-visible USER fields and Manager expense results use Manager paths', async () => {
  const employeeCall = {};
  let expenseFilter;
  User.find = (filter) => { employeeCall.filter = filter; return findChain([{
    _id: objectId('employee-1'), fullName: 'Sam Analyst', employeeId: 'EMP1', department: 'Finance', designation: 'Analyst',
    email: 'private@example.test', phoneNumber: 'private'
  }], employeeCall); };
  Expense.find = (filter) => { expenseFilter = filter; return findChain([expense('expense-2')]); };
  const result = await globalSearch({ id: 'manager-id', role: ROLES.MANAGER }, { q: 'Sam', limit: 4 });

  assert.equal(employeeCall.filter.role, ROLES.USER);
  assert.equal(Object.hasOwn(employeeCall.filter.$or[0], 'email'), false);
  assert.equal(employeeCall.fields, '_id fullName employeeId department designation');
  assert.equal(expenseFilter.user, undefined);
  assert.equal(result.groups.employees.items[0].description, 'Finance · Analyst');
  assert.equal(result.groups.employees.items[0].href, '/manager/reports/employees?employeeId=EMP1');
  assert.equal(result.groups.expenses.items[0].href, '/manager/review-queue/expense-2');
  assert.equal(JSON.stringify(result).includes('private@example.test'), false);
  assert.equal(JSON.stringify(result).includes('phoneNumber'), false);
});

test('Employee search cannot list employees and expense matching is scoped to the authenticated owner', async () => {
  let userFindCalled = false;
  let expenseFilter;
  User.find = () => { userFindCalled = true; throw new Error('Employee role must not query the directory.'); };
  Expense.find = (filter) => { expenseFilter = filter; return findChain([expense('owned-expense')]); };
  const result = await globalSearch({ id: 'employee-id', role: ROLES.USER }, { q: 'taxi', types: ['employees', 'expenses'], limit: 5 });

  assert.equal(userFindCalled, false);
  assert.equal(expenseFilter.user, 'employee-id');
  assert.equal(result.groups.employees.items.length, 0);
  assert.equal(result.groups.expenses.items[0].href, '/employee/expenses/owned-expense');
  assert.equal(result.groups.reports.items.length, 0);
});

test('requested categories only narrow role access; report catalog paths are role-safe', async () => {
  let employeeFindCalled = false;
  let expenseFindCalled = false;
  User.find = () => { employeeFindCalled = true; return findChain([]); };
  Expense.find = () => { expenseFindCalled = true; return findChain([]); };
  const result = await globalSearch({ id: 'user-id', role: ROLES.USER }, { q: 'expense', types: ['employees', 'reports'], limit: 1 });

  assert.equal(employeeFindCalled, false);
  assert.equal(expenseFindCalled, false);
  assert.equal(result.groups.reports.items[0].href, '/employee/analytics');
  assert.equal(result.groups.reports.hasMore, true);
  assert.equal(result.groups.expenses.items.length, 0);
});

test('search escapes regex metacharacters, caps each category, and reports hasMore without counts', async () => {
  const employeeCall = {};
  const expenseCall = {};
  User.find = (filter) => { employeeCall.filter = filter; return findChain([
    { _id: objectId('u1'), fullName: 'A', role: ROLES.USER }, { _id: objectId('u2'), fullName: 'B', role: ROLES.USER }, { _id: objectId('u3'), fullName: 'C', role: ROLES.USER }
  ], employeeCall); };
  Expense.find = (filter) => { expenseCall.filter = filter; return findChain([expense('e1'), expense('e2'), expense('e3')], expenseCall); };
  const result = await globalSearch({ id: 'admin', role: ROLES.ADMIN }, { q: 'a.*', limit: 2 });

  assert.equal(employeeCall.filter.$or[0].fullName.$regex, 'a\\.\\*');
  assert.equal(expenseCall.filter.$or[0].title.$regex, 'a\\.\\*');
  assert.equal(employeeCall.limit, 3);
  assert.equal(expenseCall.limit, 3);
  assert.equal(result.groups.employees.items.length, 2);
  assert.equal(result.groups.expenses.items.length, 2);
  assert.equal(result.groups.employees.hasMore, true);
  assert.equal(result.groups.expenses.hasMore, true);
});

test('no-match queries return successful empty result groups and unknown roles are denied', async () => {
  User.find = () => findChain([]);
  Expense.find = () => findChain([]);
  const result = await globalSearch({ id: 'admin', role: ROLES.ADMIN }, { q: 'zzznomatch', limit: 5 });
  for (const group of Object.values(result.groups)) assert.deepEqual(group, { items: [], hasMore: false });
  await assert.rejects(globalSearch({ id: 'unknown', role: 'UNKNOWN' }, { q: 'valid', limit: 5 }), { statusCode: 403 });
});
