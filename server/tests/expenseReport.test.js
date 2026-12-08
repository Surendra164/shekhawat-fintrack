import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '../src/constants/expense.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { expenseReportQuerySchema } from '../src/validators/expenseReportValidator.js';
import { getExpenseReport } from '../src/services/expenseReportService.js';

const originalAggregate = Expense.aggregate;
afterEach(() => { Expense.aggregate = originalAggregate; });

function mockAggregate(result) {
  let pipeline;
  Expense.aggregate = (value) => {
    pipeline = value;
    return Promise.resolve(result);
  };
  return () => pipeline;
}

test('report authorization permits ADMIN and MANAGER and rejects USER', () => {
  const authorize = authorizeRoles(ROLES.ADMIN, ROLES.MANAGER);
  for (const role of [ROLES.ADMIN, ROLES.MANAGER]) {
    let passed = false;
    authorize({ user: { role } }, null, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
  let denied;
  authorize({ user: { role: ROLES.USER } }, null, (error) => { denied = error; });
  assert.equal(denied.statusCode, 403);
});

test('report query validates defaults, model-consistent identity filters, status/category, dates, and pagination', () => {
  assert.deepEqual(expenseReportQuerySchema.parse({}), { page: 1, limit: 20 });
  const parsed = expenseReportQuerySchema.parse({ employeeId: ' EMP012 ', department: ' Finance ', limit: '100' });
  assert.equal(parsed.employeeId, 'EMP012');
  assert.equal(parsed.department, 'Finance');
  assert.equal(parsed.limit, 100);
  assert.equal(expenseReportQuerySchema.safeParse({ employeeId: ' '.repeat(3) }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ employeeId: 'x'.repeat(51) }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ department: ' '.repeat(3) }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ department: 'x'.repeat(101) }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ category: 'INVALID' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ status: 'INVALID' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ limit: '101' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ page: '0' }).success, false);
});

test('report query rejects invalid dates, reversed date ranges, and unknown identity or Mongo filter fields', () => {
  assert.equal(expenseReportQuerySchema.safeParse({ startDate: '2026-02-30' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ startDate: '2026-12-20', endDate: '2026-12-01' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ userId: '6650a4e55c7f136950000001' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ $where: 'true' }).success, false);
  assert.equal(expenseReportQuerySchema.safeParse({ unexpected: 'x' }).success, false);
});

test('date, employee, department, category, and status filters share one report pipeline', async () => {
  const getPipeline = mockAggregate([{ expenses: [], summary: [] }]);
  const query = expenseReportQuerySchema.parse({
    startDate: '2026-11-01', endDate: '2026-11-30', employeeId: 'EMP012', department: 'Finance',
    category: EXPENSE_CATEGORIES.TRAVEL, status: EXPENSE_STATUSES.PENDING, page: '2', limit: '10'
  });
  await getExpenseReport(query);
  const pipeline = getPipeline();
  assert.deepEqual(pipeline[0].$match.expenseDate, {
    $type: 'date', $gte: new Date('2026-11-01T00:00:00.000Z'), $lt: new Date('2026-12-01T00:00:00.000Z')
  });
  assert.equal(pipeline[0].$match.category, EXPENSE_CATEGORIES.TRAVEL);
  assert.equal(pipeline[0].$match.status, EXPENSE_STATUSES.PENDING);
  const lookup = pipeline.find((stage) => stage.$lookup).$lookup;
  assert.deepEqual(lookup.pipeline[1], { $match: { employeeId: 'EMP012' } });
  assert.deepEqual(lookup.pipeline[2], { $match: { department: 'Finance' } });
  assert.deepEqual(lookup.pipeline.at(-1).$project, {
    _id: 0, fullName: 1, employeeId: 1, department: 1, designation: 1
  });
  assert.ok(pipeline.at(-1).$facet.expenses.some((stage) => stage.$skip === 10));
});

test('report pagination is newest first and summary aggregates the complete filtered dataset', async () => {
  const summary = {
    totalExpenseCount: 26, totalExpenseAmount: 5200,
    pendingExpenseCount: 10, pendingExpenseAmount: 2000,
    approvedExpenseCount: 12, approvedExpenseAmount: 2400,
    rejectedExpenseCount: 4, rejectedExpenseAmount: 800
  };
  const pageRows = [{ expenseId: '6650a4e55c7f136950000001', status: 'PENDING' }];
  const getPipeline = mockAggregate([{ expenses: pageRows, summary: [summary] }]);
  const result = await getExpenseReport({ page: 2, limit: 10 });
  const facet = getPipeline().at(-1).$facet;
  assert.deepEqual(facet.expenses.slice(0, 3), [
    { $sort: { createdAt: -1, _id: -1 } }, { $skip: 10 }, { $limit: 10 }
  ]);
  assert.deepEqual(facet.summary[0].$group.totalExpenseCount, { $sum: 1 });
  assert.deepEqual(facet.summary[0].$group.pendingExpenseCount.$sum.$cond[0], {
    $eq: ['$status', EXPENSE_STATUSES.PENDING]
  });
  assert.deepEqual(result.expenses, pageRows);
  assert.deepEqual(result.summary, summary);
  assert.deepEqual(result.pagination, { page: 2, limit: 10, totalItems: 26, totalPages: 3 });
});

test('report projects safe expense and employee details without credentials or Cloudinary public IDs', async () => {
  const getPipeline = mockAggregate([{ expenses: [], summary: [] }]);
  await getExpenseReport({ page: 1, limit: 20 });
  const project = getPipeline().at(-1).$facet.expenses.at(-1).$project;
  assert.equal(project.expenseId.$toString, '$_id');
  assert.deepEqual(project.employee, 1);
  assert.equal(project.billImage.$cond[1].secureUrl, '$billImage.secureUrl');
  assert.equal(Object.hasOwn(project.billImage.$cond[1], 'publicId'), false);
  const lookup = getPipeline().find((stage) => stage.$lookup).$lookup;
  assert.equal(lookup.from, User.collection.name);
  assert.ok(lookup.pipeline[0].$match.deletedAt);
});

test('empty report returns zero summary values and empty pagination safely', async () => {
  mockAggregate([{ expenses: [], summary: [] }]);
  const result = await getExpenseReport({ page: 1, limit: 20 });
  assert.deepEqual(result, {
    expenses: [],
    summary: {
      totalExpenseCount: 0, totalExpenseAmount: 0,
      pendingExpenseCount: 0, pendingExpenseAmount: 0,
      approvedExpenseCount: 0, approvedExpenseAmount: 0,
      rejectedExpenseCount: 0, rejectedExpenseAmount: 0
    },
    pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 }
  });
});

test('report aggregation is read-only', async () => {
  const getPipeline = mockAggregate([{ expenses: [], summary: [] }]);
  let writes = 0;
  Expense.updateOne = () => { writes += 1; };
  Expense.findOneAndUpdate = () => { writes += 1; };
  await getExpenseReport({ page: 1, limit: 20 });
  assert.equal(writes, 0);
  assert.ok(getPipeline().every((stage) => !stage.$set && !stage.$merge && !stage.$out));
});
