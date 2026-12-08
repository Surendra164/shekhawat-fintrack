import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import mongoose from 'mongoose';
import Expense from '../src/models/Expense.js';
import { submitExpense } from '../src/services/expenseService.js';
import {
  assertExpenseSubmissionAllowed,
  DEFAULT_ORGANIZATION_SETTINGS
} from '../src/services/organizationSettingsService.js';

const originalCreate = Expense.create;
afterEach(() => { Expense.create = originalCreate; });

const baseExpense = {
  title: 'Taxi to office',
  category: 'TRAVEL',
  amount: 900,
  expenseDate: new Date('2026-12-01T00:00:00Z'),
  paymentMethod: 'UPI',
  receiptNumber: null
};

function settings(overrides = {}) {
  return {
    ...DEFAULT_ORGANIZATION_SETTINGS,
    expenseSubmission: { ...DEFAULT_ORGANIZATION_SETTINGS.expenseSubmission, ...overrides.expenseSubmission },
    receiptRequirements: { ...DEFAULT_ORGANIZATION_SETTINGS.receiptRequirements, ...overrides.receiptRequirements }
  };
}

test('disabled organization policy rejects submission before duplicate lookup or upload', async () => {
  let duplicateLookups = 0;
  await assert.rejects(submitExpense('employee-id', baseExpense, null, {
    settingsReader: async () => settings({ expenseSubmission: { enabled: false } }),
    duplicateFinder: async () => { duplicateLookups += 1; return null; },
    imageUploader: async () => { throw new Error('upload must not run'); }
  }), { statusCode: 403 });
  assert.equal(duplicateLookups, 0);
});

test('configured maximum rejects an over-limit expense before duplicate lookup', async () => {
  await assert.rejects(submitExpense('employee-id', { ...baseExpense, amount: 901 }, null, {
    settingsReader: async () => settings({ expenseSubmission: { maxAmount: 900 } }),
    duplicateFinder: async () => { throw new Error('duplicate lookup must not run'); }
  }), { statusCode: 400, message: /configured limit of 900/ });
});

test('required receipt policies reject missing images at the inclusive threshold', async () => {
  assert.throws(() => assertExpenseSubmissionAllowed(baseExpense, null, settings({
    receiptRequirements: { requiredForAll: true }
  })), { statusCode: 400, message: /bill image is required/i });
  assert.throws(() => assertExpenseSubmissionAllowed({ ...baseExpense, amount: 5000 }, null, settings({
    receiptRequirements: { requiredAboveAmount: 5000 }
  })), { statusCode: 400, message: /bill image is required/i });
  assert.doesNotThrow(() => assertExpenseSubmissionAllowed({ ...baseExpense, amount: 4999 }, null, settings({
    receiptRequirements: { requiredAboveAmount: 5000 }
  })));
});

test('valid bill image satisfies receipt requirement and submission persists pending status', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  const billImageFile = { buffer: Buffer.from('synthetic image fixture') };
  let created;
  Expense.create = async (record) => {
    created = record;
    return { ...record, _id: new mongoose.Types.ObjectId(), createdAt: new Date(), updatedAt: new Date() };
  };
  const result = await submitExpense(employeeId, baseExpense, billImageFile, {
    settingsReader: async () => settings({
      expenseSubmission: { enabled: true, maxAmount: 1000 },
      receiptRequirements: { requiredForAll: true }
    }),
    duplicateFinder: async () => null,
    imageUploader: async () => ({ publicId: 'synthetic/test-image', secureUrl: 'https://example.invalid/test.webp' }),
    notify: async () => {}
  });
  assert.equal(created.user, employeeId);
  assert.equal(created.status, 'PENDING');
  assert.equal(created.billImage.publicId, 'synthetic/test-image');
  assert.equal(result.expense.status, 'PENDING');
});

test('notification persistence failure is logged safely and does not fail a completed submission', async () => {
  const employeeId = new mongoose.Types.ObjectId();
  Expense.create = async (record) => ({ ...record, _id: new mongoose.Types.ObjectId(), createdAt: new Date(), updatedAt: new Date() });
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    const result = await submitExpense(employeeId, baseExpense, null, {
      settingsReader: async () => settings(),
      duplicateFinder: async () => null,
      notify: async () => { throw new Error('private notification failure detail'); }
    });
    assert.equal(result.expense.status, 'PENDING');
  } finally {
    console.error = originalError;
  }
  assert.equal(logs.length, 1);
  assert.equal(JSON.stringify(logs).includes('private notification failure detail'), false);
  assert.equal(JSON.stringify(logs).includes('EXPENSE_SUBMITTED'), true);
});
