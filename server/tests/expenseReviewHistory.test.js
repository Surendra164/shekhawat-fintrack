import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { reviewExpenseIdParamsSchema } from '../src/validators/expenseValidator.js';
import { getExpenseReviewHistory } from '../src/services/expenseService.js';

const originalFindOne = Expense.findOne;
const originalFindOneAndUpdate = Expense.findOneAndUpdate;
const originalUpdateOne = Expense.updateOne;
afterEach(() => {
  Expense.findOne = originalFindOne;
  Expense.findOneAndUpdate = originalFindOneAndUpdate;
  Expense.updateOne = originalUpdateOne;
});

const expenseId = '6650a4e55c7f136950000001';
const employeeId = '6650a4e55c7f136950000002';
const managerId = '6650a4e55c7f136950000009';

function mockRead(expense) {
  const query = {
    select(fields) { query.fields = fields; return query; },
    populate(options) { query.populateOptions = options; return query; },
    lean: async () => expense
  };
  Expense.findOne = (filter) => { query.filter = filter; return query; };
  return query;
}

const safeEmployee = {
  _id: employeeId,
  fullName: 'Rahul Sharma',
  employeeId: 'EMP001',
  department: 'Finance',
  designation: 'Analyst',
  email: 'employee-secret@example.com',
  password: 'secret-hash',
  tokenVersion: 4,
  phoneNumber: '555-0100'
};
const safeManager = {
  _id: managerId,
  fullName: 'Priya Manager',
  employeeId: 'MGR001',
  department: 'Finance',
  designation: 'Manager',
  email: 'manager-secret@example.com',
  password: 'manager-hash',
  tokenVersion: 5,
  phoneNumber: '555-0110'
};

function expenseWith(status, overrides = {}) {
  return {
    _id: expenseId,
    user: safeEmployee,
    title: 'Taxi to client meeting',
    status,
    createdAt: new Date('2026-12-07T09:00:00.000Z'),
    reviewedBy: status === 'PENDING' ? null : safeManager,
    reviewedAt: status === 'PENDING' ? null : new Date('2026-12-07T10:00:00.000Z'),
    managerComment: status === 'REJECTED' ? 'Receipt is missing.' : null,
    ...overrides
  };
}

test('USER history query is scoped to the authenticated owner and excludes other employees with 404', async () => {
  const ownQuery = mockRead(expenseWith('PENDING'));
  const ownResult = await getExpenseReviewHistory(expenseId, { id: employeeId, role: ROLES.USER });
  assert.deepEqual(ownQuery.filter, { _id: expenseId, user: employeeId });
  assert.deepEqual(ownResult.reviewHistory, []);

  mockRead(null);
  await assert.rejects(
    getExpenseReviewHistory(expenseId, { id: '6650a4e55c7f136950000003', role: ROLES.USER }),
    (error) => error.statusCode === 404
  );
});

test('MANAGER and ADMIN can view another employee history without client-supplied ownership', async () => {
  for (const role of [ROLES.MANAGER, ROLES.ADMIN]) {
    const query = mockRead(expenseWith('PENDING'));
    await getExpenseReviewHistory(expenseId, { id: managerId, role });
    assert.deepEqual(query.filter, { _id: expenseId });
  }
});

test('authorization permits USER, MANAGER, and ADMIN', () => {
  const authorize = authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN);
  for (const role of [ROLES.USER, ROLES.MANAGER, ROLES.ADMIN]) {
    let passed = false;
    authorize({ user: { role } }, null, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
});

test('invalid expense ObjectId fails validation and missing expense returns 404', async () => {
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: 'bad-id' }).success, false);
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId, userId: employeeId }).success, false);
  mockRead(null);
  await assert.rejects(
    getExpenseReviewHistory(expenseId, { id: managerId, role: ROLES.MANAGER }),
    (error) => error.statusCode === 404
  );
});

test('PENDING expense returns no fabricated review events', async () => {
  mockRead(expenseWith('PENDING', {
    reviewedBy: null, reviewedAt: null, managerComment: null
  }));
  const result = await getExpenseReviewHistory(expenseId, { id: employeeId, role: ROLES.USER });
  assert.deepEqual(result.reviewHistory, []);
});

test('APPROVED expense returns the stored approval decision', async () => {
  mockRead(expenseWith('APPROVED'));
  const result = await getExpenseReviewHistory(expenseId, { id: managerId, role: ROLES.MANAGER });
  assert.deepEqual(result.reviewHistory, [{
    action: 'APPROVED',
    reviewedBy: { fullName: 'Priya Manager', employeeId: 'MGR001', department: 'Finance', designation: 'Manager' },
    reviewedAt: new Date('2026-12-07T10:00:00.000Z')
  }]);
});

test('REJECTED expense returns the stored rejection comment and decision', async () => {
  mockRead(expenseWith('REJECTED'));
  const result = await getExpenseReviewHistory(expenseId, { id: managerId, role: ROLES.ADMIN });
  assert.equal(result.reviewHistory[0].action, 'REJECTED');
  assert.equal(result.reviewHistory[0].managerComment, 'Receipt is missing.');
  assert.equal(result.reviewHistory[0].reviewedBy.fullName, 'Priya Manager');
});

test('history response exposes safe employee and reviewer fields only', async () => {
  const query = mockRead(expenseWith('APPROVED'));
  const result = await getExpenseReviewHistory(expenseId, { id: employeeId, role: ROLES.USER });
  assert.deepEqual(query.populateOptions, [
    { path: 'user', select: 'fullName employeeId department designation', match: { deletedAt: { $exists: false } } },
    { path: 'reviewedBy', select: 'fullName employeeId department designation', match: { deletedAt: { $exists: false } } }
  ]);
  const serialized = JSON.stringify(result);
  for (const forbidden of ['password', 'tokenVersion', 'email', 'phoneNumber', 'deletedAt', 'secret-hash']) {
    assert.equal(serialized.includes(forbidden), false);
  }
  assert.deepEqual(result.employee, {
    fullName: 'Rahul Sharma', employeeId: 'EMP001', department: 'Finance', designation: 'Analyst'
  });
});

test('missing employee returns 404 and missing reviewer is represented as null safely', async () => {
  mockRead(expenseWith('APPROVED', { user: null }));
  await assert.rejects(
    getExpenseReviewHistory(expenseId, { id: managerId, role: ROLES.MANAGER }),
    (error) => error.statusCode === 404
  );

  mockRead(expenseWith('REJECTED', { reviewedBy: null }));
  const result = await getExpenseReviewHistory(expenseId, { id: managerId, role: ROLES.MANAGER });
  assert.equal(result.reviewHistory[0].reviewedBy, null);
  assert.equal(result.reviewHistory[0].managerComment, 'Receipt is missing.');
});

test('history retrieval is read-only and uses only a find query', async () => {
  const query = mockRead(expenseWith('PENDING'));
  let writes = 0;
  Expense.findOneAndUpdate = () => { writes += 1; throw new Error('Unexpected write'); };
  Expense.updateOne = () => { writes += 1; throw new Error('Unexpected write'); };
  const snapshot = structuredClone(expenseWith('PENDING'));
  await getExpenseReviewHistory(expenseId, { id: employeeId, role: ROLES.USER });
  assert.equal(writes, 0);
  assert.equal(query.filter.user, employeeId);
  assert.deepEqual(snapshot, expenseWith('PENDING'));
});
