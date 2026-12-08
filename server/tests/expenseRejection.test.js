import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { rejectExpenseBodySchema, reviewExpenseIdParamsSchema } from '../src/validators/expenseValidator.js';
import { rejectPendingExpense } from '../src/services/expenseService.js';

const originalFindOneAndUpdate = Expense.findOneAndUpdate;
const originalExists = Expense.exists;
afterEach(() => {
  Expense.findOneAndUpdate = originalFindOneAndUpdate;
  Expense.exists = originalExists;
});

const expenseId = '6650a4e55c7f136950000001';
const managerId = '6650a4e55c7f136950000009';
const rejectWithoutNotification = (id, actor, comment) => rejectPendingExpense(id, actor, comment, { notify: async () => {} });

function mockUpdate(updatedExpense) {
  let filter;
  let update;
  let options;
  const query = {
    select(fields) { query.fields = fields; return query; },
    lean: async () => updatedExpense
  };
  Expense.findOneAndUpdate = (nextFilter, nextUpdate, nextOptions) => {
    filter = nextFilter;
    update = nextUpdate;
    options = nextOptions;
    return query;
  };
  return { getCall: () => ({ filter, update, options }) };
}

test('Manager can reject a pending expense atomically with the authenticated identity and trimmed comment', async () => {
  const originalFields = {
    _id: expenseId, user: '6650a4e55c7f136950000002', title: 'Taxi', category: 'TRAVEL', amount: 300,
    expenseDate: new Date('2026-12-06T00:00:00.000Z'), description: 'Client trip', vendor: 'Cab Co',
    paymentMethod: 'UPI', receiptNumber: 'R-7', billImage: null, createdAt: new Date('2026-12-07T09:00:00.000Z')
  };
  const updated = {
    ...originalFields, status: 'REJECTED', managerComment: 'Receipt is missing required details.',
    reviewedBy: managerId, reviewedAt: new Date(), updatedAt: new Date()
  };
  const { getCall } = mockUpdate(updated);
  const before = Date.now();
  const result = await rejectWithoutNotification(expenseId, managerId, '  Receipt is missing required details.  ');
  const after = Date.now();
  const { filter, update, options } = getCall();

  assert.deepEqual(filter, { _id: expenseId, status: 'PENDING' });
  assert.equal(update.$set.status, 'REJECTED');
  assert.equal(update.$set.managerComment, 'Receipt is missing required details.');
  assert.equal(update.$set.reviewedBy, managerId);
  assert.ok(update.$set.reviewedAt.getTime() >= before && update.$set.reviewedAt.getTime() <= after);
  assert.deepEqual(Object.keys(update.$set).sort(), ['managerComment', 'reviewedAt', 'reviewedBy', 'status']);
  assert.deepEqual(options, { new: true, runValidators: true });
  assert.equal(result.status, 'REJECTED');
  assert.equal(result.managerComment, 'Receipt is missing required details.');
  assert.equal(result.reviewedBy, managerId);
  assert.equal(result.id, expenseId);
  for (const [key, value] of Object.entries(originalFields)) {
    if (key !== '_id') assert.deepEqual(result[key === 'user' ? 'user' : key], value);
  }
});

test('authorization permits only Manager', () => {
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

test('missing, null, empty, whitespace-only, and overlong comments fail validation', () => {
  for (const body of [undefined, {}, { managerComment: null }, { managerComment: '' }, { managerComment: '   ' }]) {
    assert.equal(rejectExpenseBodySchema.safeParse(body).success, false);
  }
  assert.equal(rejectExpenseBodySchema.safeParse({ managerComment: 'x'.repeat(1001) }).success, false);
  assert.equal(rejectExpenseBodySchema.safeParse({ managerComment: 'x'.repeat(1000) }).success, true);
});

test('expense ID validation rejects malformed IDs', () => {
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId }).success, true);
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: 'invalid' }).success, false);
});

test('missing expense returns 404', async () => {
  mockUpdate(null);
  Expense.exists = async () => false;
  await assert.rejects(rejectWithoutNotification(expenseId, managerId, 'Invalid receipt'), (error) => error.statusCode === 404);
});

test('approved and rejected expenses return 409 and are never overwritten', async () => {
  const { getCall } = mockUpdate(null);
  for (const status of ['APPROVED', 'REJECTED']) {
    const existingDecision = { _id: expenseId, status, reviewedBy: '6650a4e55c7f136950000007' };
    Expense.exists = async () => existingDecision;
    await assert.rejects(
      rejectWithoutNotification(expenseId, managerId, 'Declined'),
      (error) => error.statusCode === 409 && /Only pending expenses can be rejected/.test(error.message)
    );
    assert.equal(existingDecision.status, status);
    assert.notEqual(existingDecision.reviewedBy, managerId);
  }
  assert.deepEqual(getCall().filter, { _id: expenseId, status: 'PENDING' });
});

test('client cannot forge reviewer, status, owner, comment alternatives, or other protected fields', () => {
  for (const body of [
    { managerComment: 'Declined', reviewedBy: managerId },
    { managerComment: 'Declined', reviewedAt: '2026-12-07T09:00:00.000Z' },
    { managerComment: 'Declined', status: 'APPROVED' },
    { managerComment: 'Declined', user: '6650a4e55c7f136950000002' },
    { managerComment: 'Declined', title: 'Changed title' },
    { managerComment: 'Declined', unexpected: true }
  ]) assert.equal(rejectExpenseBodySchema.safeParse(body).success, false);
});

test('concurrent approval or rejection cannot overwrite the first completed review', async () => {
  const { getCall } = mockUpdate(null);
  const completedDecision = { _id: expenseId, status: 'APPROVED', reviewedBy: '6650a4e55c7f136950000007' };
  Expense.exists = async () => completedDecision;
  await assert.rejects(rejectWithoutNotification(expenseId, managerId, 'Declined'), (error) => error.statusCode === 409);
  assert.deepEqual(getCall().filter, { _id: expenseId, status: 'PENDING' });
  assert.equal(completedDecision.status, 'APPROVED');
  assert.notEqual(completedDecision.reviewedBy, managerId);
});
