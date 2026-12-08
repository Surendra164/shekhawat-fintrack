import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { reviewExpenseIdParamsSchema } from '../src/validators/expenseValidator.js';
import { getExpenseReviewDetails } from '../src/services/expenseService.js';

const originalFindById = Expense.findById;
afterEach(() => { Expense.findById = originalFindById; });

function mockExpenseQuery(expense) {
  const query = {
    select(fields) { query.selectedFields = fields; return query; },
    populate(options) { query.populateOptions = options; return query; },
    lean: async () => expense
  };
  Expense.findById = (id) => { query.id = id; return query; };
  return query;
}

test('review details authorization allows Manager and rejects USER and ADMIN', () => {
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

test('valid ID returns review fields and safe employee data from one populated expense query', async () => {
  const user = {
    _id: '6650a4e55c7f136950000002', fullName: 'Rahul Sharma', employeeId: 'EMP001',
    department: 'Finance', designation: 'Analyst', email: 'private@example.com',
    password: 'secret-hash', tokenVersion: 4, phoneNumber: '555-0100'
  };
  const expense = {
    _id: '6650a4e55c7f136950000001', title: 'Taxi to client meeting', category: 'TRAVEL', amount: 1250.5,
    expenseDate: new Date('2026-12-06T00:00:00.000Z'), description: 'Client visit', vendor: 'City Cabs',
    paymentMethod: 'UPI', receiptNumber: 'RCPT-4821',
    billImage: { publicId: 'private-public-id', secureUrl: 'https://example.com/receipt.jpg', metadata: { format: 'jpg', width: 1200, height: 800, bytes: 2000 } },
    status: 'PENDING', managerComment: null, reviewedBy: null, reviewedAt: null,
    createdAt: new Date('2026-12-07T09:00:00.000Z'), user
  };
  const query = mockExpenseQuery(expense);
  const result = await getExpenseReviewDetails(expense._id);
  assert.equal(query.id, expense._id);
  assert.match(query.selectedFields, /reviewedBy/);
  assert.deepEqual(query.populateOptions, {
    path: 'user', select: 'fullName employeeId department designation', match: { deletedAt: { $exists: false } }
  });
  assert.deepEqual(result.employee, {
    fullName: 'Rahul Sharma', employeeId: 'EMP001', department: 'Finance', designation: 'Analyst'
  });
  assert.deepEqual(result.billImage, {
    secureUrl: 'https://example.com/receipt.jpg',
    metadata: { format: 'jpg', width: 1200, height: 800, bytes: 2000 }
  });
  assert.equal(result.expenseId, expense._id);
  assert.equal(result.submittedAt.toISOString(), '2026-12-07T09:00:00.000Z');
  for (const field of ['password', 'email', 'tokenVersion', 'phoneNumber', 'publicId', 'user']) {
    assert.equal(Object.hasOwn(result, field), false);
    assert.equal(JSON.stringify(result).includes(field), false);
  }
});

test('PENDING, APPROVED, and REJECTED historical expenses can be viewed without changing them', async () => {
  for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
    const original = {
      _id: '6650a4e55c7f136950000001', title: 'Expense', category: 'FOOD', amount: 20,
      expenseDate: new Date('2026-12-06T00:00:00.000Z'), paymentMethod: 'CASH', status,
      managerComment: 'Reviewed', reviewedBy: '6650a4e55c7f136950000003',
      reviewedAt: new Date('2026-12-07T09:00:00.000Z'), createdAt: new Date('2026-12-07T08:00:00.000Z'),
      user: { fullName: 'Rahul', employeeId: 'EMP001', department: 'Finance', designation: 'Analyst' }
    };
    mockExpenseQuery(original);
    const snapshot = structuredClone(original);
    const result = await getExpenseReviewDetails(original._id);
    assert.equal(result.status, status);
    assert.deepEqual(original, snapshot);
  }
});

test('missing expense and unavailable employee both return 404', async () => {
  mockExpenseQuery(null);
  await assert.rejects(getExpenseReviewDetails('6650a4e55c7f136950000001'), (error) => error.statusCode === 404);
  mockExpenseQuery({ _id: '6650a4e55c7f136950000001', user: null });
  await assert.rejects(getExpenseReviewDetails('6650a4e55c7f136950000001'), (error) => error.statusCode === 404);
});

test('review details path parameter requires a MongoDB ObjectId', () => {
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: '6650a4e55c7f136950000001' }).success, true);
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: 'not-an-object-id' }).success, false);
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: '6650a4e55c7f136950000001', userId: 'ignored' }).success, false);
});
