import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { myReviewStatusQuerySchema } from '../src/validators/expenseValidator.js';
import { listMyExpenseReviewStatuses } from '../src/services/expenseService.js';

const originalFind = Expense.find;
const originalCountDocuments = Expense.countDocuments;
afterEach(() => {
  Expense.find = originalFind;
  Expense.countDocuments = originalCountDocuments;
});

const userId = '6650a4e55c7f136950000002';
const expenseId = '6650a4e55c7f136950000001';

function fixture(overrides = {}) {
  return {
    _id: expenseId,
    title: 'Taxi to client meeting',
    category: 'TRAVEL',
    amount: 1250.5,
    expenseDate: new Date('2026-12-06T00:00:00.000Z'),
    vendor: 'City Cabs',
    paymentMethod: 'UPI',
    receiptNumber: 'RCPT-4821',
    billImage: {
      publicId: 'private-cloudinary-id',
      secureUrl: 'https://example.com/receipt.jpg',
      metadata: { format: 'jpg', width: 1200, height: 800, bytes: 2000 }
    },
    status: 'PENDING',
    managerComment: null,
    reviewedAt: null,
    createdAt: new Date('2026-12-07T09:00:00.000Z'),
    password: 'should-not-be-selected',
    tokenVersion: 12,
    ...overrides
  };
}

function mockFind(expenses, totalItems = expenses.length) {
  const query = {
    select(fields) { query.fields = fields; return query; },
    sort(sortOrder) { query.sortOrder = sortOrder; return query; },
    skip(value) { query.skipValue = value; return query; },
    limit(value) { query.limitValue = value; return query; },
    lean: async () => expenses
  };
  Expense.find = (filter) => { query.filter = filter; return query; };
  Expense.countDocuments = async (filter) => { query.countFilter = filter; return totalItems; };
  return query;
}

test('USER can retrieve their own review statuses scoped by authenticated ID', async () => {
  const query = mockFind([fixture()]);
  const result = await listMyExpenseReviewStatuses(userId, { page: 1, limit: 20 });
  assert.deepEqual(query.filter, { user: userId });
  assert.deepEqual(query.countFilter, query.filter);
  assert.equal(result.expenses.length, 1);
});

test('endpoint role authorization permits USER and rejects MANAGER and ADMIN', () => {
  const authorize = authorizeRoles(ROLES.USER);
  let passed = false;
  authorize({ user: { role: ROLES.USER } }, null, (error) => { assert.equal(error, undefined); passed = true; });
  assert.equal(passed, true);
  for (const role of [ROLES.MANAGER, ROLES.ADMIN]) {
    let denied;
    authorize({ user: { role } }, null, (error) => { denied = error; });
    assert.equal(denied.statusCode, 403);
  }
});

test('client cannot select another employee because unknown identity query fields are rejected', () => {
  assert.equal(myReviewStatusQuerySchema.safeParse({ employeeId: 'EMP099' }).success, false);
  assert.equal(myReviewStatusQuerySchema.safeParse({ userId }).success, false);
});

test('PENDING, APPROVED, and REJECTED status filters are applied', async () => {
  for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
    const query = mockFind([fixture({ status })]);
    const parsed = myReviewStatusQuerySchema.parse({ status });
    await listMyExpenseReviewStatuses(userId, parsed);
    assert.deepEqual(query.filter, { user: userId, status });
  }
});

test('inclusive UTC date filters are applied to expenseDate', async () => {
  const query = mockFind([]);
  const parsed = myReviewStatusQuerySchema.parse({ startDate: '2026-12-01', endDate: '2026-12-31' });
  await listMyExpenseReviewStatuses(userId, parsed);
  assert.deepEqual(query.filter.expenseDate, {
    $gte: new Date('2026-12-01T00:00:00.000Z'),
    $lt: new Date('2027-01-01T00:00:00.000Z')
  });
});

test('invalid status, invalid calendar dates, unknown fields, and reversed dates fail validation', () => {
  assert.equal(myReviewStatusQuerySchema.safeParse({ status: 'INVALID' }).success, false);
  assert.equal(myReviewStatusQuerySchema.safeParse({ startDate: '2026-02-30' }).success, false);
  assert.equal(myReviewStatusQuerySchema.safeParse({ startDate: '2026-12-31', endDate: '2026-12-01' }).success, false);
  assert.equal(myReviewStatusQuerySchema.safeParse({ surprise: 'x' }).success, false);
});

test('pagination defaults, maximum, and page offsets are applied', async () => {
  assert.deepEqual(myReviewStatusQuerySchema.parse({}), { page: 1, limit: 20 });
  assert.equal(myReviewStatusQuerySchema.safeParse({ limit: '100' }).success, true);
  assert.equal(myReviewStatusQuerySchema.safeParse({ limit: '101' }).success, false);
  const query = mockFind([fixture()], 41);
  const parsed = myReviewStatusQuerySchema.parse({ page: '3', limit: '20' });
  const result = await listMyExpenseReviewStatuses(userId, parsed);
  assert.equal(query.skipValue, 40);
  assert.equal(query.limitValue, 20);
  assert.deepEqual(query.sortOrder, { createdAt: -1, _id: -1 });
  assert.deepEqual(result.pagination, { page: 3, limit: 20, totalItems: 41, totalPages: 3 });
});

test('empty results return an empty array and zero pagination totals', async () => {
  mockFind([], 0);
  const result = await listMyExpenseReviewStatuses(userId, { page: 1, limit: 20 });
  assert.deepEqual(result, {
    expenses: [],
    pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 }
  });
});

test('review status response includes rejection comment and safe bill image metadata', async () => {
  mockFind([fixture({
    status: 'REJECTED', managerComment: 'Receipt is missing.', reviewedAt: new Date('2026-12-08T10:00:00.000Z')
  })]);
  const result = await listMyExpenseReviewStatuses(userId, { page: 1, limit: 20 });
  assert.equal(result.expenses[0].managerComment, 'Receipt is missing.');
  assert.equal(result.expenses[0].reviewedAt.toISOString(), '2026-12-08T10:00:00.000Z');
  assert.equal(result.expenses[0].billImage.publicId, undefined);
  const serialized = JSON.stringify(result);
  for (const secret of ['password', 'tokenVersion', 'private-cloudinary-id', 'jwt', 'secret']) {
    assert.equal(serialized.includes(secret), false);
  }
});

test('pending and approved review timestamps and comments follow status rules', async () => {
  const approvedAt = new Date('2026-12-08T10:00:00.000Z');
  mockFind([
    fixture({ status: 'PENDING', managerComment: 'stale', reviewedAt: approvedAt }),
    fixture({ status: 'APPROVED', managerComment: null, reviewedAt: approvedAt })
  ]);
  const result = await listMyExpenseReviewStatuses(userId, { page: 1, limit: 20 });
  assert.equal(result.expenses[0].reviewedAt, null);
  assert.equal(result.expenses[0].managerComment, null);
  assert.equal(result.expenses[1].reviewedAt, approvedAt);
  assert.equal(result.expenses[1].managerComment, null);
});

test('results use newest submission first and retrieval does not write records', async () => {
  const newestFirst = [
    fixture({ _id: expenseId, createdAt: new Date('2026-12-08T09:00:00.000Z') }),
    fixture({ _id: '6650a4e55c7f136950000003', createdAt: new Date('2026-12-07T09:00:00.000Z') })
  ];
  const snapshot = structuredClone(newestFirst);
  const query = mockFind(newestFirst);
  let writes = 0;
  Expense.updateOne = () => { writes += 1; throw new Error('Unexpected write'); };
  Expense.findOneAndUpdate = () => { writes += 1; throw new Error('Unexpected write'); };
  const result = await listMyExpenseReviewStatuses(userId, { page: 1, limit: 20 });
  assert.deepEqual(query.sortOrder, { createdAt: -1, _id: -1 });
  assert.equal(result.expenses[0].id, expenseId);
  assert.equal(writes, 0);
  assert.deepEqual(newestFirst, snapshot);
});
