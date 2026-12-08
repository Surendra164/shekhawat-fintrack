import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { EXPENSE_STATUSES } from '../src/constants/expense.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { employeeReportQuerySchema } from '../src/validators/expenseReportValidator.js';
import { getEmployeeExpenseReport } from '../src/services/expenseReportService.js';

const originalAggregate = User.aggregate;
const originalUserUpdateOne = User.updateOne;
const originalExpenseUpdateOne = Expense.updateOne;
afterEach(() => {
  User.aggregate = originalAggregate;
  User.updateOne = originalUserUpdateOne;
  Expense.updateOne = originalExpenseUpdateOne;
});

function mockAggregate(result) {
  let pipeline;
  User.aggregate = (value) => {
    pipeline = value;
    return Promise.resolve(result);
  };
  return () => pipeline;
}

const employeeSummary = {
  employee: {
    fullName: 'Rahul Sharma', employeeId: 'EMP001', department: 'Finance', designation: 'Analyst'
  },
  totalExpenseCount: 5, totalExpenseAmount: 12500,
  pendingExpenseCount: 2, pendingExpenseAmount: 4000,
  approvedExpenseCount: 2, approvedExpenseAmount: 6000,
  rejectedExpenseCount: 1, rejectedExpenseAmount: 2500
};

test('ADMIN and MANAGER are allowed, USER is forbidden, and unauthenticated requests receive 401', () => {
  const authorize = authorizeRoles(ROLES.ADMIN, ROLES.MANAGER);
  for (const role of [ROLES.ADMIN, ROLES.MANAGER]) {
    let passed = false;
    authorize({ user: { role } }, null, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
  let denied;
  authorize({ user: { role: ROLES.USER } }, null, (error) => { denied = error; });
  assert.equal(denied.statusCode, 403);
  let unauthenticated;
  authorize({}, null, (error) => { unauthenticated = error; });
  assert.equal(unauthenticated.statusCode, 401);
});

test('employee report query validates dates, ranges, filters, pagination, and sorting strictly', () => {
  assert.deepEqual(employeeReportQuerySchema.parse({}), {
    page: 1, limit: 20, sortBy: 'totalAmount', sortOrder: 'desc'
  });
  const parsed = employeeReportQuerySchema.parse({
    startDate: '2026-01-01', endDate: '2026-01-31', department: ' Finance ', employeeId: ' EMP001 ',
    page: '2', limit: '50', sortBy: 'employeeName', sortOrder: 'asc'
  });
  assert.equal(parsed.department, 'Finance');
  assert.equal(parsed.employeeId, 'EMP001');
  assert.equal(parsed.startDate.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(parsed.endDate.toISOString(), '2026-01-31T00:00:00.000Z');
  for (const invalid of [
    { startDate: '2026-02-30' },
    { startDate: '2026-02-02', endDate: '2026-02-01' },
    { sortBy: 'amount' },
    { sortOrder: 'sideways' },
    { employeeId: ' '.repeat(2) },
    { employeeId: 'x'.repeat(51) },
    { department: 'x'.repeat(101) },
    { page: '0' },
    { limit: '101' },
    { userId: 'client-controlled' },
    { $where: 'true' }
  ]) assert.equal(employeeReportQuerySchema.safeParse(invalid).success, false);
});

test('department and employee filters apply to regular non-deleted employee accounts', async () => {
  const getPipeline = mockAggregate([{ employees: [], metadata: [] }]);
  await getEmployeeExpenseReport(employeeReportQuerySchema.parse({ department: 'Finance', employeeId: 'EMP001' }));
  const pipeline = getPipeline();
  assert.deepEqual(pipeline[0].$match, {
    role: ROLES.USER,
    deletedAt: { $exists: false },
    employeeId: 'EMP001',
    department: 'Finance'
  });
});

test('date filtering is inclusive by UTC calendar day inside the employee expense lookup', async () => {
  const getPipeline = mockAggregate([{ employees: [], metadata: [] }]);
  const query = employeeReportQuerySchema.parse({ startDate: '2026-02-01', endDate: '2026-02-28' });
  await getEmployeeExpenseReport(query);
  const lookup = getPipeline().find((stage) => stage.$lookup).$lookup;
  const match = lookup.pipeline[0].$match;
  assert.deepEqual(match.$expr, { $eq: ['$user', '$$employeeObjectId'] });
  assert.equal(match.expenseDate.$gte.toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(match.expenseDate.$lt.toISOString(), '2026-03-01T00:00:00.000Z');
});

test('lookup calculates total and per-status count and amount aggregates in MongoDB', async () => {
  const getPipeline = mockAggregate([{ employees: [], metadata: [] }]);
  await getEmployeeExpenseReport(employeeReportQuerySchema.parse({}));
  const group = getPipeline().find((stage) => stage.$lookup).$lookup.pipeline[1].$group;
  assert.deepEqual(group.totalExpenseCount, { $sum: 1 });
  assert.deepEqual(group.totalExpenseAmount, { $sum: '$amount' });
  for (const status of Object.values(EXPENSE_STATUSES)) {
    const prefix = status.toLowerCase();
    assert.deepEqual(group[`${prefix}ExpenseCount`].$sum.$cond[0], { $eq: ['$status', status] });
    assert.equal(group[`${prefix}ExpenseAmount`].$sum.$cond[1], '$amount');
    assert.equal(group[`${prefix}ExpenseAmount`].$sum.$cond[2], 0);
  }
});

test('employees with no matching expenses remain in the result with zero statistics', async () => {
  const getPipeline = mockAggregate([{ employees: [{
    employee: employeeSummary.employee,
    totalExpenseCount: 0, totalExpenseAmount: 0,
    pendingExpenseCount: 0, pendingExpenseAmount: 0,
    approvedExpenseCount: 0, approvedExpenseAmount: 0,
    rejectedExpenseCount: 0, rejectedExpenseAmount: 0
  }], metadata: [{ totalItems: 1 }] }]);
  const result = await getEmployeeExpenseReport({ page: 1, limit: 20, sortBy: 'totalAmount', sortOrder: 'desc' });
  assert.ok(getPipeline().some((stage) => stage.$lookup));
  assert.equal(getPipeline().some((stage) => stage.$unwind), false);
  assert.equal(result.employees[0].totalExpenseCount, 0);
  assert.deepEqual(result.employees[0].employee, employeeSummary.employee);
});

test('pagination count is taken before page slicing and returned summary metrics remain intact', async () => {
  const getPipeline = mockAggregate([{ employees: [employeeSummary], metadata: [{ totalItems: 41 }] }]);
  const result = await getEmployeeExpenseReport({
    page: 2, limit: 20, sortBy: 'totalCount', sortOrder: 'desc'
  });
  const facet = getPipeline().at(-1).$facet;
  assert.ok(facet.employees.some((stage) => stage.$skip === 20));
  assert.ok(facet.employees.some((stage) => stage.$limit === 20));
  assert.deepEqual(facet.metadata, [{ $count: 'totalItems' }]);
  assert.deepEqual(result.employees[0], employeeSummary);
  assert.deepEqual(result.pagination, { page: 2, limit: 20, totalItems: 41, totalPages: 3 });
});

test('employee report supports ascending and descending sort fields with stable employee ID tie-breaker', async () => {
  for (const [sortBy, sortField] of [
    ['totalAmount', 'totalExpenseAmount'],
    ['totalCount', 'totalExpenseCount'],
    ['employeeName', 'employee.fullName']
  ]) {
    for (const [sortOrder, direction] of [['asc', 1], ['desc', -1]]) {
      const getPipeline = mockAggregate([{ employees: [], metadata: [] }]);
      await getEmployeeExpenseReport({ page: 1, limit: 20, sortBy, sortOrder });
      assert.deepEqual(getPipeline().at(-1).$facet.employees[0].$sort, { [sortField]: direction, _id: 1 });
    }
  }
});

test('employee report uses safe employee projection and read-only aggregation', async () => {
  const getPipeline = mockAggregate([{ employees: [], metadata: [] }]);
  let writes = 0;
  User.updateOne = () => { writes += 1; };
  Expense.updateOne = () => { writes += 1; };
  await getEmployeeExpenseReport({ page: 1, limit: 20, sortBy: 'employeeName', sortOrder: 'asc' });
  const pipeline = getPipeline();
  const project = pipeline.find((stage) => stage.$facet).$facet.employees.at(-1).$project;
  assert.deepEqual(project.employee, 1);
  assert.equal(Object.hasOwn(project, 'password'), false);
  assert.equal(Object.hasOwn(project, 'tokenVersion'), false);
  assert.equal(writes, 0);
  assert.equal(pipeline.some((stage) => stage.$merge || stage.$out), false);
});

test('empty employee report returns zero employees and zero pagination totals', async () => {
  mockAggregate([{ employees: [], metadata: [] }]);
  const result = await getEmployeeExpenseReport({ page: 1, limit: 20 });
  assert.deepEqual(result, {
    employees: [],
    pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 }
  });
});
