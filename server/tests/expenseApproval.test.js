import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { approveExpenseBodySchema, reviewExpenseIdParamsSchema } from '../src/validators/expenseValidator.js';
import { approvePendingExpense } from '../src/services/expenseService.js';

const originalFindOneAndUpdate = Expense.findOneAndUpdate;
const originalExists = Expense.exists;
afterEach(() => {
  Expense.findOneAndUpdate = originalFindOneAndUpdate;
  Expense.exists = originalExists;
});

const expenseId = '6650a4e55c7f136950000001';
const managerId = '6650a4e55c7f136950000009';
const approveWithoutNotification = (id, actor) => approvePendingExpense(id, actor, { notify: async () => {} });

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
  return { query, getCall: () => ({ filter, update, options }) };
}

test('Manager can approve a pending expense using authenticated identity and a conditional atomic update', async () => {
  const existing = {
    _id: expenseId, user: '6650a4e55c7f136950000002', title: 'Taxi', category: 'TRAVEL', amount: 300,
    expenseDate: new Date('2026-12-06T00:00:00.000Z'), description: 'Client trip', vendor: 'Cab Co',
    paymentMethod: 'UPI', receiptNumber: 'R-7', billImage: null,
    status: 'APPROVED', reviewedBy: managerId, reviewedAt: new Date(), managerComment: null,
    createdAt: new Date('2026-12-07T09:00:00.000Z'), updatedAt: new Date()
  };
  const { getCall } = mockUpdate(existing);
  const before = Date.now();
  const result = await approveWithoutNotification(expenseId, managerId);
  const after = Date.now();
  const { filter, update, options } = getCall();

  assert.deepEqual(filter, { _id: expenseId, status: 'PENDING' });
  assert.equal(update.$set.status, 'APPROVED');
  assert.equal(update.$set.reviewedBy, managerId);
  assert.equal(update.$set.managerComment, null);
  assert.deepEqual(Object.keys(update.$set).sort(), ['managerComment', 'reviewedAt', 'reviewedBy', 'status']);
  assert.ok(update.$set.reviewedAt.getTime() >= before && update.$set.reviewedAt.getTime() <= after);
  assert.deepEqual(options, { new: true, runValidators: true });
  assert.equal(result.id, expenseId);
  assert.equal(result.user, existing.user);
  assert.equal(result.title, existing.title);
  assert.equal(result.category, existing.category);
  assert.equal(result.amount, existing.amount);
  assert.equal(result.status, 'APPROVED');
  assert.equal(result.reviewedBy, managerId);
});

test('notification persistence failure does not reverse a completed approval', async () => {
  const existing = { _id: expenseId, user: '6650a4e55c7f136950000002', status: 'APPROVED', reviewedBy: managerId };
  mockUpdate(existing);
  const result = await approvePendingExpense(expenseId, managerId, {
    notify: async () => { throw new Error('private notification failure detail'); }
  });
  assert.equal(result.status, 'APPROVED');
});

test('authorization permits Manager only', () => {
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

test('missing expense returns 404 and invalid expense ID is rejected as 400 by validation', async () => {
  mockUpdate(null);
  Expense.exists = async () => false;
  await assert.rejects(approveWithoutNotification(expenseId, managerId), (error) => error.statusCode === 404);
  assert.equal(reviewExpenseIdParamsSchema.safeParse({ expenseId: 'bad-id' }).success, false);
});

test('approved and rejected expenses return 409 without changing their decision', async () => {
  mockUpdate(null);
  for (const previousStatus of ['APPROVED', 'REJECTED']) {
    Expense.exists = async () => ({ _id: expenseId, status: previousStatus });
    await assert.rejects(
      approveWithoutNotification(expenseId, managerId),
      (error) => error.statusCode === 409 && /Only pending expenses can be approved/.test(error.message)
    );
  }
});

test('concurrent review conflict uses a pending-only update and never overwrites the completed decision', async () => {
  const competingDecision = { _id: expenseId, status: 'REJECTED', reviewedBy: '6650a4e55c7f136950000007' };
  const { getCall } = mockUpdate(null);
  Expense.exists = async () => competingDecision;
  await assert.rejects(approveWithoutNotification(expenseId, managerId), (error) => error.statusCode === 409);
  assert.deepEqual(getCall().filter, { _id: expenseId, status: 'PENDING' });
  assert.equal(competingDecision.status, 'REJECTED');
  assert.notEqual(competingDecision.reviewedBy, managerId);
});

test('approval body allows no fields and rejects client supplied review or protected fields', () => {
  assert.deepEqual(approveExpenseBodySchema.parse(undefined), {});
  for (const body of [
    { reviewedBy: managerId }, { status: 'APPROVED' }, { user: '6650a4e55c7f136950000002' },
    { managerComment: 'Approved' }, { reviewedAt: '2026-12-07T09:00:00.000Z' }
  ]) assert.equal(approveExpenseBodySchema.safeParse(body).success, false);
});
