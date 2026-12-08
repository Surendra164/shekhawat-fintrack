import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import mongoose from 'mongoose';
import Expense from '../src/models/Expense.js';
import { findPotentialDuplicateWarning } from '../src/services/expenseDuplicateService.js';
import { submitExpense, updatePendingExpense } from '../src/services/expenseService.js';
import { DEFAULT_ORGANIZATION_SETTINGS } from '../src/services/organizationSettingsService.js';

const originalMethods = {
  find: Expense.find,
  findOne: Expense.findOne,
  findOneAndUpdate: Expense.findOneAndUpdate,
  create: Expense.create
};
const userId = new mongoose.Types.ObjectId();
const expenseDate = new Date('2026-06-14T00:00:00.000Z');
const baseExpense = {
  user: userId,
  title: 'Taxi to office',
  category: 'TRAVEL',
  amount: 950,
  expenseDate,
  vendor: 'City Cab',
  paymentMethod: 'UPI',
  status: 'PENDING'
};

function mockDuplicateFind(records) {
  let lastFilter;
  Expense.find = (filter) => {
    lastFilter = filter;
    const query = {
      select() { return this; },
      async lean() {
        return records.filter((record) => record.user.toString() === filter.user.toString()
          && record.expenseDate >= filter.expenseDate.$gte
          && record.expenseDate < filter.expenseDate.$lt
          && record.amount === filter.amount
          && record.category === filter.category
          && filter.status.$in.includes(record.status)
          && (!filter._id || record._id.toString() !== filter._id.$ne.toString()));
      }
    };
    return query;
  };
  return () => lastFilter;
}

function makeRecord(overrides = {}) {
  return { ...baseExpense, _id: new mongoose.Types.ObjectId(), ...overrides };
}

function mockExpenseCreate() {
  let created = false;
  Expense.create = async (data) => {
    created = true;
    return {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date()
    };
  };
  return () => created;
}

afterEach(() => {
  Object.assign(Expense, originalMethods);
});

test('returns no warning when the same-user candidate query finds no match', async () => {
  const getFilter = mockDuplicateFind([]);
  const warning = await findPotentialDuplicateWarning(userId, baseExpense);

  assert.equal(warning, null);
  assert.equal(getFilter().user.toString(), userId.toString());
  assert.deepEqual(getFilter().category, baseExpense.category);
  assert.equal(getFilter().amount, baseExpense.amount);
});

test('warns for an existing expense with the same user, UTC date, amount, category, and vendor', async () => {
  const match = makeRecord();
  mockDuplicateFind([match]);

  const warning = await findPotentialDuplicateWarning(userId, baseExpense);
  assert.equal(warning.code, 'POTENTIAL_DUPLICATE');
  assert.deepEqual(warning.matchingExpenseIds, [match._id.toString()]);
});

test('warns when vendor names are similar, but not when both supplied vendors differ', async () => {
  const similarVendor = makeRecord({ vendor: 'City Cabs' });
  mockDuplicateFind([similarVendor]);
  assert.ok(await findPotentialDuplicateWarning(userId, baseExpense));

  mockDuplicateFind([makeRecord({ vendor: 'Northern Hardware' })]);
  assert.equal(await findPotentialDuplicateWarning(userId, baseExpense), null);
});

test('does not warn for a matching expense belonging to another user', async () => {
  mockDuplicateFind([makeRecord({ user: new mongoose.Types.ObjectId() })]);
  assert.equal(await findPotentialDuplicateWarning(userId, baseExpense), null);
});

test('excludes the current expense ID from duplicate checks during update', async () => {
  const current = makeRecord();
  const getFilter = mockDuplicateFind([current]);
  Expense.findOne = () => ({
    select() { return this; },
    async lean() { return current; }
  });
  Expense.findOneAndUpdate = (_filter, update) => ({
    select() { return this; },
    async lean() { return { ...current, ...update.$set, updatedAt: new Date() }; }
  });

  const result = await updatePendingExpense(current._id, userId, { title: 'Updated taxi' });
  assert.equal(result.duplicateWarning, null);
  assert.equal(getFilter()._id.$ne.toString(), current._id.toString());
});

test('submits successfully and returns a warning instead of blocking a duplicate', async () => {
  const match = makeRecord();
  mockDuplicateFind([match]);
  const wasCreated = mockExpenseCreate();

  const result = await submitExpense(userId, baseExpense, undefined, {
    settingsReader: async () => DEFAULT_ORGANIZATION_SETTINGS,
    notify: async () => {}
  });
  assert.equal(wasCreated(), true);
  assert.equal(result.expense.status, 'PENDING');
  assert.equal(result.duplicateWarning.code, 'POTENTIAL_DUPLICATE');
});
