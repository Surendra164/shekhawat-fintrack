import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import mongoose from 'mongoose';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '../src/constants/expense.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import {
  employeeExpenseAnalyticsQuerySchema,
  expenseAnalyticsDateRangeSchema,
  monthlyExpenseAnalyticsQuerySchema
} from '../src/validators/expenseAnalyticsValidator.js';
import {
  getEmployeeExpenseAnalytics,
  getExpenseCategoriesAnalytics,
  getExpenseSummary,
  getMonthlyExpenseAnalytics
} from '../src/services/expenseAnalyticsService.js';

const originalAggregate = Expense.aggregate;
const originalFindOne = User.findOne;

function mockAggregate(result) {
  let pipeline;
  Expense.aggregate = (value) => {
    pipeline = value;
    return Promise.resolve(result);
  };
  return () => pipeline;
}

afterEach(() => {
  Expense.aggregate = originalAggregate;
  User.findOne = originalFindOne;
});

test('summary returns aggregate totals and builds status count, amount, and average stages', async () => {
  const getPipeline = mockAggregate([{
    totalExpenseCount: 3,
    totalExpenseAmount: 450,
    pendingExpenseCount: 1,
    pendingExpenseAmount: 100,
    approvedExpenseCount: 1,
    approvedExpenseAmount: 200,
    rejectedExpenseCount: 1,
    rejectedExpenseAmount: 150,
    averageExpenseAmount: 150
  }]);

  const summary = await getExpenseSummary({ id: new mongoose.Types.ObjectId().toString(), role: ROLES.ADMIN }, {});
  assert.equal(summary.totalExpenseAmount, 450);
  assert.equal(summary.pendingExpenseCount, 1);
  assert.equal(summary.approvedExpenseAmount, 200);
  assert.equal(summary.rejectedExpenseAmount, 150);
  assert.equal(summary.averageExpenseAmount, 150);

  const group = getPipeline()[1].$group;
  assert.deepEqual(group.pendingExpenseCount.$sum.$cond[0].$eq, ['$status', EXPENSE_STATUSES.PENDING]);
  assert.deepEqual(group.pendingExpenseAmount.$sum.$cond[2], 0);
  assert.equal(group.averageExpenseAmount.$avg, '$amount');
});

test('empty summary returns zero values', async () => {
  mockAggregate([]);
  const summary = await getExpenseSummary({ id: new mongoose.Types.ObjectId().toString(), role: ROLES.USER }, {});
  assert.equal(summary.totalExpenseCount, 0);
  assert.equal(summary.totalExpenseAmount, 0);
  assert.equal(summary.averageExpenseAmount, 0);
});

test('category breakdown includes configured categories and avoids NaN for zero totals', async () => {
  const getPipeline = mockAggregate([{ categoryTotals: [], grandTotal: [] }]);
  const result = await getExpenseCategoriesAnalytics(
    { id: new mongoose.Types.ObjectId().toString(), role: ROLES.USER },
    {}
  );

  assert.deepEqual(result.categories.map(({ category }) => category), Object.values(EXPENSE_CATEGORIES));
  assert.ok(result.categories.every(({ expenseCount, totalAmount, percentageOfTotal }) =>
    expenseCount === 0 && totalAmount === 0 && percentageOfTotal === 0));
  assert.ok(!JSON.stringify(result).includes('NaN'));
  assert.ok(getPipeline()[1].$facet.categoryTotals);
});

test('category percentages use the total amount across categories', async () => {
  mockAggregate([{
    categoryTotals: [{ _id: EXPENSE_CATEGORIES.FOOD, expenseCount: 2, totalAmount: 25 }],
    grandTotal: [{ totalAmount: 50 }]
  }]);
  const result = await getExpenseCategoriesAnalytics({ id: 'user-id', role: ROLES.ADMIN }, {});
  const food = result.categories.find(({ category }) => category === EXPENSE_CATEGORIES.FOOD);
  assert.equal(food.percentageOfTotal, 50);
  assert.equal(result.categories.find(({ category }) => category === EXPENSE_CATEGORIES.HOTEL).percentageOfTotal, 0);
});

test('monthly analytics processes the aggregate document array, fills months, and scopes USER by authenticated ID', async () => {
  const userId = new mongoose.Types.ObjectId();
  const getPipeline = mockAggregate([
    {
      _id: { year: 2025, month: 3 },
      totalExpenseCount: 2,
      totalExpenseAmount: 300,
      pendingAmount: 100,
      approvedAmount: 200,
      rejectedAmount: 0
    }
  ]);
  const result = await getMonthlyExpenseAnalytics({ id: userId.toString(), role: ROLES.USER }, { year: 2025 });

  assert.equal(result.months.length, 12);
  assert.equal(result.months[2].monthName, 'March');
  assert.equal(result.months[2].totalExpenseAmount, 300);
  assert.equal(result.months[0].totalExpenseCount, 0);
  assert.equal(getPipeline()[0].$match.user.toString(), userId.toString());
  assert.equal(getPipeline()[0].$match.expenseDate.$gte.toISOString(), '2025-01-01T00:00:00.000Z');
  assert.equal(getPipeline()[0].$match.expenseDate.$lt.toISOString(), '2026-01-01T00:00:00.000Z');
});

test('monthly analytics handles an empty result with zero months', async () => {
  mockAggregate([]);
  const result = await getMonthlyExpenseAnalytics({ id: 'admin-id', role: ROLES.ADMIN }, { year: 2024 });
  assert.equal(result.months.length, 12);
  assert.ok(result.months.every(({ totalExpenseCount, totalExpenseAmount }) =>
    totalExpenseCount === 0 && totalExpenseAmount === 0));
});

test('employee analytics paginates safe aggregate output and filters employeeId', async () => {
  const employeeObjectId = new mongoose.Types.ObjectId();
  let userFilter;
  User.findOne = (filter) => {
    userFilter = filter;
    return { select() { return this; }, lean: async () => ({ _id: employeeObjectId }) };
  };
  const employee = {
    employeeId: 'EMP021', employeeName: 'Neha Sharma', totalExpenseCount: 2,
    totalExpenseAmount: 500, pendingAmount: 100, approvedAmount: 400, rejectedAmount: 0
  };
  const getPipeline = mockAggregate([{ employees: [employee], metadata: [{ totalItems: 1 }] }]);

  const result = await getEmployeeExpenseAnalytics(
    { id: 'manager-id', role: ROLES.MANAGER },
    { employeeId: 'EMP021', page: 2, limit: 10 }
  );
  assert.deepEqual(userFilter, { employeeId: 'EMP021' });
  assert.equal(getPipeline()[0].$match.user.toString(), employeeObjectId.toString());
  assert.equal(result.employees[0].employeeName, 'Neha Sharma');
  assert.deepEqual(result.pagination, { page: 2, limit: 10, totalItems: 1, totalPages: 1 });
  assert.ok(getPipeline().some((stage) => stage.$lookup?.from === User.collection.name));
  const lookup = getPipeline().find((stage) => stage.$lookup)?.$lookup;
  assert.deepEqual(lookup.pipeline[1].$project, { _id: 0, employeeId: 1, fullName: 1 });
});

test('employee analytics returns an empty page for an unknown employee and empty aggregates', async () => {
  User.findOne = () => ({ select() { return this; }, lean: async () => null });
  const result = await getEmployeeExpenseAnalytics(
    { id: 'admin-id', role: ROLES.ADMIN },
    { employeeId: 'UNKNOWN', page: 1, limit: 20 }
  );
  assert.deepEqual(result, {
    employees: [],
    pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 }
  });
});

test('analytics date filters are inclusive UTC dates and reject reversed ranges', () => {
  const valid = expenseAnalyticsDateRangeSchema.safeParse({ startDate: '2026-02-01', endDate: '2026-02-28' });
  assert.equal(valid.success, true);
  assert.equal(valid.data.startDate.toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(expenseAnalyticsDateRangeSchema.safeParse({ startDate: '2026-03-01', endDate: '2026-02-28' }).success, false);
  assert.equal(expenseAnalyticsDateRangeSchema.safeParse({ startDate: '2026-02-30' }).success, false);
  assert.equal(expenseAnalyticsDateRangeSchema.safeParse({ unexpected: 'x' }).success, false);
});

test('summary date query filters include the entire end calendar date in UTC', async () => {
  const getPipeline = mockAggregate([]);
  await getExpenseSummary(
    { id: 'manager-id', role: ROLES.MANAGER },
    { startDate: new Date('2026-02-01T00:00:00.000Z'), endDate: new Date('2026-02-28T00:00:00.000Z') }
  );
  const dateFilter = getPipeline()[0].$match.expenseDate;
  assert.equal(dateFilter.$gte.toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(dateFilter.$lt.toISOString(), '2026-03-01T00:00:00.000Z');
});

test('year, employee ID, and pagination query inputs are validated', () => {
  assert.equal(monthlyExpenseAnalyticsQuerySchema.safeParse({ year: '2024' }).success, true);
  assert.equal(monthlyExpenseAnalyticsQuerySchema.safeParse({ year: '24' }).success, false);
  assert.equal(monthlyExpenseAnalyticsQuerySchema.safeParse({ year: '2024', employeeId: 'EMP1' }).success, false);
  assert.equal(employeeExpenseAnalyticsQuerySchema.safeParse({ employeeId: 'EMP1', limit: '100' }).success, true);
  assert.equal(employeeExpenseAnalyticsQuerySchema.safeParse({ limit: '101' }).success, false);
});

test('analytics endpoint role policy permits Manager and Admin employee reports but rejects USER', () => {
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

test('analytics query pipelines use authenticated USER identity and do not use a supplied user ID', async () => {
  const userId = new mongoose.Types.ObjectId();
  const getPipeline = mockAggregate([]);
  await getExpenseSummary({ id: userId.toString(), role: ROLES.USER }, {});
  const match = getPipeline()[0].$match;
  assert.equal(match.user.toString(), userId.toString());
  assert.equal(Object.hasOwn(match, 'userId'), false);
});
