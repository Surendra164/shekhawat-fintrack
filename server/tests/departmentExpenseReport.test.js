import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '../src/constants/expense.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { departmentReportQuerySchema } from '../src/validators/expenseReportValidator.js';
import { getDepartmentExpenseReport } from '../src/services/expenseReportService.js';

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

test('ADMIN and MANAGER access department reports; USER receives 403 and unauthenticated requests receive 401', () => {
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

test('department report query validates strict filters, dates, pagination, and sorting', () => {
  assert.deepEqual(departmentReportQuerySchema.parse({}), {
    page: 1, limit: 20, sortBy: 'totalAmount', sortOrder: 'desc'
  });
  const query = departmentReportQuerySchema.parse({
    startDate: '2026-03-01', endDate: '2026-03-31', department: ' Finance ',
    category: 'TRAVEL', status: 'APPROVED', page: '2', limit: '40', sortBy: 'department', sortOrder: 'asc'
  });
  assert.equal(query.department, 'Finance');
  assert.equal(query.category, EXPENSE_CATEGORIES.TRAVEL);
  assert.equal(query.status, EXPENSE_STATUSES.APPROVED);
  for (const invalid of [
    { startDate: '2026-02-30' },
    { startDate: '2026-03-31', endDate: '2026-03-01' },
    { department: ' ' },
    { department: 'D'.repeat(101) },
    { category: 'UNKNOWN' },
    { status: 'UNKNOWN' },
    { page: '0' },
    { limit: '101' },
    { sortBy: 'employeeCount' },
    { sortOrder: 'DESC' },
    { userId: 'client-id' },
    { $where: 'true' }
  ]) assert.equal(departmentReportQuerySchema.safeParse(invalid).success, false);
});

test('employee eligibility and department filtering happen before grouping', async () => {
  const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
  await getDepartmentExpenseReport(departmentReportQuerySchema.parse({ department: 'Finance' }));
  assert.deepEqual(getPipeline()[0].$match, {
    role: ROLES.USER,
    deletedAt: { $exists: false },
    department: 'Finance'
  });
  assert.deepEqual(getPipeline()[1].$group, {
    _id: '$department',
    employeeCount: { $sum: 1 },
    employeeIds: { $push: '$_id' }
  });
});

test('department, date, category, and status filters reach the correct pipeline stages', async () => {
  const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
  const query = departmentReportQuerySchema.parse({
    department: 'Finance', startDate: '2026-02-01', endDate: '2026-02-28',
    category: 'FOOD', status: 'REJECTED'
  });
  await getDepartmentExpenseReport(query);
  const pipeline = getPipeline();
  assert.equal(pipeline[0].$match.department, 'Finance');
  const lookup = pipeline.find((stage) => stage.$lookup).$lookup;
  const expenseMatch = lookup.pipeline[0].$match;
  assert.deepEqual(expenseMatch.$expr, { $in: ['$user', '$$departmentEmployeeIds'] });
  assert.equal(expenseMatch.expenseDate.$gte.toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(expenseMatch.expenseDate.$lt.toISOString(), '2026-03-01T00:00:00.000Z');
  assert.equal(expenseMatch.category, 'FOOD');
  assert.equal(expenseMatch.status, 'REJECTED');
});

test('employee count is calculated before expense lookup and cannot inflate from multiple expenses', async () => {
  const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
  await getDepartmentExpenseReport(departmentReportQuerySchema.parse({}));
  const pipeline = getPipeline();
  const groupIndex = pipeline.findIndex((stage) => stage.$group);
  const lookupIndex = pipeline.findIndex((stage) => stage.$lookup);
  assert.ok(groupIndex >= 0 && groupIndex < lookupIndex);
  assert.equal(pipeline.some((stage) => stage.$unwind), false);
  assert.deepEqual(pipeline[groupIndex].$group.employeeCount, { $sum: 1 });
});

test('expense lookup computes total and pending, approved, and rejected count and amount metrics', async () => {
  const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
  await getDepartmentExpenseReport({ page: 1, limit: 20, sortBy: 'totalAmount', sortOrder: 'desc' });
  const group = getPipeline().find((stage) => stage.$lookup).$lookup.pipeline[1].$group;
  assert.deepEqual(group.totalExpenseCount, { $sum: 1 });
  assert.deepEqual(group.totalExpenseAmount, { $sum: '$amount' });
  for (const status of Object.values(EXPENSE_STATUSES)) {
    const prefix = status.toLowerCase();
    assert.deepEqual(group[`${prefix}ExpenseCount`].$sum.$cond[0], { $eq: ['$status', status] });
    assert.equal(group[`${prefix}ExpenseAmount`].$sum.$cond[1], '$amount');
  }
});

test('departments with employees and no matching expenses remain with zero totals', async () => {
  const zeroReport = {
    department: 'Operations', employeeCount: 3,
    totalExpenseCount: 0, totalExpenseAmount: 0,
    pendingExpenseCount: 0, pendingExpenseAmount: 0,
    approvedExpenseCount: 0, approvedExpenseAmount: 0,
    rejectedExpenseCount: 0, rejectedExpenseAmount: 0
  };
  const getPipeline = mockAggregate([{ departments: [zeroReport], metadata: [{ totalItems: 1 }] }]);
  const result = await getDepartmentExpenseReport({ page: 1, limit: 20, sortBy: 'totalAmount', sortOrder: 'desc' });
  assert.ok(getPipeline().some((stage) => stage.$lookup));
  assert.equal(result.departments[0].employeeCount, 3);
  assert.equal(result.departments[0].totalExpenseCount, 0);
});

test('pagination totals departments before slicing the sorted result page', async () => {
  const getPipeline = mockAggregate([{ departments: [{ department: 'Finance' }], metadata: [{ totalItems: 37 }] }]);
  const result = await getDepartmentExpenseReport({
    page: 2, limit: 10, sortBy: 'totalCount', sortOrder: 'asc'
  });
  const facet = getPipeline().at(-1).$facet;
  assert.deepEqual(facet.departments[0].$sort, { totalExpenseCount: 1, _id: 1 });
  assert.ok(facet.departments.some((stage) => stage.$skip === 10));
  assert.ok(facet.departments.some((stage) => stage.$limit === 10));
  assert.deepEqual(facet.metadata, [{ $count: 'totalItems' }]);
  assert.deepEqual(result.pagination, { page: 2, limit: 10, totalItems: 37, totalPages: 4 });
});

test('department report sorting supports all fields in both directions', async () => {
  for (const [sortBy, field] of [
    ['totalAmount', 'totalExpenseAmount'], ['totalCount', 'totalExpenseCount'], ['department', 'department']
  ]) {
    for (const [sortOrder, direction] of [['asc', 1], ['desc', -1]]) {
      const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
      await getDepartmentExpenseReport({ page: 1, limit: 20, sortBy, sortOrder });
      assert.deepEqual(getPipeline().at(-1).$facet.departments[0].$sort, { [field]: direction, _id: 1 });
    }
  }
});

test('empty results have zero pagination, output is safe, and aggregation performs no writes', async () => {
  const getPipeline = mockAggregate([{ departments: [], metadata: [] }]);
  let writes = 0;
  User.updateOne = () => { writes += 1; };
  Expense.updateOne = () => { writes += 1; };
  const result = await getDepartmentExpenseReport({ page: 1, limit: 20, sortBy: 'department', sortOrder: 'asc' });
  assert.deepEqual(result, {
    departments: [],
    pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 }
  });
  assert.equal(writes, 0);
  assert.equal(getPipeline().some((stage) => stage.$merge || stage.$out), false);
  const project = getPipeline().at(-1).$facet.departments.at(-1).$project;
  assert.equal(Object.hasOwn(project, 'password'), false);
  assert.equal(Object.hasOwn(project, 'tokenVersion'), false);
});
