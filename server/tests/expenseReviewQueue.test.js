import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '../src/constants/expense.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { pendingReviewQuerySchema } from '../src/validators/expenseValidator.js';
import { listPendingExpensesForReview } from '../src/services/expenseService.js';

const originalAggregate = Expense.aggregate;

afterEach(() => { Expense.aggregate = originalAggregate; });

test('review queue authorization allows only Manager', () => {
  const authorize = authorizeRoles(ROLES.MANAGER);
  let passed = false;
  authorize({ user: { role: ROLES.MANAGER } }, null, (error) => { assert.equal(error, undefined); passed = true; });
  assert.equal(passed, true);
  for (const role of [ROLES.USER, ROLES.ADMIN]) {
    let denied;
    authorize({ user: { role } }, null, (error) => { denied = error; });
    assert.equal(denied.statusCode, 403);
  }
});

test('queue aggregates only pending records, joins an allow-listed employee, and pages oldest submissions first', async () => {
  let pipeline;
  const employee = { fullName: 'Neha Sharma', employeeId: 'EMP021', department: 'Finance', designation: 'Analyst' };
  const resultExpense = {
    expenseId: '6650a4e55c7f136950000001', title: 'Taxi', category: 'TRAVEL', amount: 125,
    expenseDate: new Date('2026-12-06T00:00:00.000Z'), description: 'Client visit', vendor: 'City Cabs',
    paymentMethod: 'UPI', receiptNumber: 'R-1', billImage: { secureUrl: 'https://example.com/bill.jpg', metadata: { format: 'jpg', width: 100, height: 80, bytes: 500 } },
    submittedAt: new Date('2026-12-07T09:00:00.000Z'), status: 'PENDING', employee
  };
  Expense.aggregate = (value) => {
    pipeline = value;
    return Promise.resolve([{ expenses: [resultExpense], metadata: [{ totalItems: 21 }] }]);
  };
  const data = await listPendingExpensesForReview({ page: 2, limit: 10 });
  assert.deepEqual(pipeline[0].$match, { status: EXPENSE_STATUSES.PENDING });
  assert.deepEqual(pipeline.find((stage) => stage.$lookup).$lookup.pipeline.at(-1).$project,
    { _id: 0, fullName: 1, employeeId: 1, department: 1, designation: 1 });
  assert.deepEqual(pipeline.at(-1).$facet.expenses.slice(0, 3), [
    { $sort: { createdAt: 1, _id: 1 } }, { $skip: 10 }, { $limit: 10 }
  ]);
  assert.equal(data.expenses[0].status, 'PENDING');
  assert.deepEqual(data.expenses[0].employee, employee);
  assert.deepEqual(data.pagination, { page: 2, limit: 10, totalItems: 21, totalPages: 3 });
  const serialized = JSON.stringify(data);
  for (const forbidden of ['password', 'tokenVersion', 'deletedAt', 'passwordHash', 'publicId']) {
    assert.equal(serialized.includes(forbidden), false);
  }
  assert.equal(pipeline.at(-1).$facet.expenses.at(-1).$project.billImage.$cond[1].secureUrl, '$billImage.secureUrl');
});

test('category and inclusive UTC expense date filters apply to pending queue', async () => {
  let pipeline;
  Expense.aggregate = (value) => { pipeline = value; return Promise.resolve([{ expenses: [], metadata: [] }]); };
  const query = pendingReviewQuerySchema.parse({ category: EXPENSE_CATEGORIES.FOOD, startDate: '2026-01-02', endDate: '2026-01-03' });
  const result = await listPendingExpensesForReview({ ...query, page: 1, limit: 20 });
  assert.deepEqual(pipeline[0].$match, {
    status: 'PENDING', category: 'FOOD',
    expenseDate: { $gte: new Date('2026-01-02T00:00:00.000Z'), $lt: new Date('2026-01-04T00:00:00.000Z') }
  });
  assert.deepEqual(result, { expenses: [], pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } });
});

test('employeeId filter is resolved inside the safe lookup without client identity fields', async () => {
  let pipeline;
  Expense.aggregate = (value) => { pipeline = value; return Promise.resolve([{ expenses: [], metadata: [] }]); };
  await listPendingExpensesForReview({ page: 1, limit: 20, employeeId: 'EMP021' });
  const lookup = pipeline.find((stage) => stage.$lookup).$lookup;
  assert.deepEqual(lookup.pipeline[1], { $match: { employeeId: 'EMP021' } });
  assert.equal(Object.hasOwn(pipeline[0].$match, 'user'), false);
});

test('review queue query defaults, limits, date ranges, and rejects invalid or unknown values', () => {
  assert.deepEqual(pendingReviewQuerySchema.parse({}), { page: 1, limit: 20 });
  assert.equal(pendingReviewQuerySchema.safeParse({ limit: '100' }).success, true);
  assert.equal(pendingReviewQuerySchema.safeParse({ limit: '101' }).success, false);
  assert.equal(pendingReviewQuerySchema.safeParse({ page: '0' }).success, false);
  assert.equal(pendingReviewQuerySchema.safeParse({ category: 'INVALID' }).success, false);
  assert.equal(pendingReviewQuerySchema.safeParse({ startDate: '2026-02-30' }).success, false);
  assert.equal(pendingReviewQuerySchema.safeParse({ startDate: '2026-03-02', endDate: '2026-03-01' }).success, false);
  assert.equal(pendingReviewQuerySchema.safeParse({ userId: 'someone' }).success, false);
});
