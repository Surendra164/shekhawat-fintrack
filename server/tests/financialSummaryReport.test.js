import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { financialSummaryQuerySchema } from '../src/validators/expenseReportValidator.js';
import { getFinancialSummaryReport } from '../src/services/expenseReportService.js';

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

test('ADMIN and MANAGER may access; USER receives 403 and missing authentication receives 401', () => {
  const authorize = authorizeRoles(ROLES.ADMIN, ROLES.MANAGER);
  for (const role of [ROLES.ADMIN, ROLES.MANAGER]) {
    let passed = false;
    authorize({ user: { role } }, null, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
  let forbidden;
  authorize({ user: { role: ROLES.USER } }, null, (error) => { forbidden = error; });
  assert.equal(forbidden.statusCode, 403);
  let unauthorized;
  authorize({}, null, (error) => { unauthorized = error; });
  assert.equal(unauthorized.statusCode, 401);
});

test('financial summary query validates dates, range, model-consistent filters, enums, and unknown keys', () => {
  const query = financialSummaryQuerySchema.parse({
    startDate: '2026-04-01', endDate: '2026-04-30', department: ' Finance ', employeeId: ' EMP001 ',
    category: 'TRAVEL', status: 'PENDING'
  });
  assert.equal(query.department, 'Finance');
  assert.equal(query.employeeId, 'EMP001');
  assert.equal(query.startDate.toISOString(), '2026-04-01T00:00:00.000Z');
  for (const invalid of [
    { startDate: '2026-02-30' },
    { startDate: '2026-04-30', endDate: '2026-04-01' },
    { department: ' ' }, { department: 'D'.repeat(101) },
    { employeeId: ' ' }, { employeeId: 'E'.repeat(51) },
    { category: 'INVALID' }, { status: 'INVALID' },
    { userId: 'forged' }, { employeeObjectId: 'forged' }, { $where: 'true' }
  ]) assert.equal(financialSummaryQuerySchema.safeParse(invalid).success, false);
});

test('financial summary uses one Mongo aggregation with shared filters and safe employee lookup', async () => {
  const getPipeline = mockAggregate([{
    totalExpenseCount: 6, totalExpenseAmount: 1200, averageExpenseAmount: 200,
    highestExpenseAmount: 500, lowestExpenseAmount: 50,
    pendingExpenseCount: 3, pendingExpenseAmount: 350,
    approvedExpenseCount: 2, approvedExpenseAmount: 700,
    rejectedExpenseCount: 1, rejectedExpenseAmount: 150
  }]);
  const query = financialSummaryQuerySchema.parse({
    startDate: '2026-04-01', endDate: '2026-04-30', department: 'Finance', employeeId: 'EMP001',
    category: 'TRAVEL', status: 'PENDING'
  });
  const result = await getFinancialSummaryReport(query);
  const pipeline = getPipeline();
  assert.equal(pipeline.length, 5);
  assert.equal(pipeline[0].$match.expenseDate.$gte.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(pipeline[0].$match.expenseDate.$lt.toISOString(), '2026-05-01T00:00:00.000Z');
  assert.equal(pipeline[0].$match.category, 'TRAVEL');
  assert.equal(pipeline[0].$match.status, 'PENDING');
  const lookup = pipeline.find((stage) => stage.$lookup).$lookup;
  assert.equal(lookup.from, User.collection.name);
  assert.equal(lookup.pipeline[0].$match.department, 'Finance');
  assert.equal(lookup.pipeline[0].$match.employeeId, 'EMP001');
  assert.equal(lookup.pipeline[0].$match.role, ROLES.USER);
  assert.deepEqual(lookup.pipeline.at(-1).$project, { _id: 1 });
  assert.ok(pipeline.some((stage) => stage.$group));
  assert.ok(pipeline.some((stage) => stage.$unwind));
  assert.deepEqual(result.filters, {
    startDate: '2026-04-01', endDate: '2026-04-30', department: 'Finance',
    employeeId: 'EMP001', category: 'TRAVEL', status: 'PENDING'
  });
});

test('financial summary returns overall, per-status, percentage, and spending metrics', async () => {
  mockAggregate([{
    totalExpenseCount: 6, totalExpenseAmount: 1200, averageExpenseAmount: 200,
    highestExpenseAmount: 500, lowestExpenseAmount: 50,
    pendingExpenseCount: 3, pendingExpenseAmount: 350,
    approvedExpenseCount: 2, approvedExpenseAmount: 700,
    rejectedExpenseCount: 1, rejectedExpenseAmount: 150
  }]);
  const result = await getFinancialSummaryReport({});
  assert.deepEqual(result.overall, {
    totalExpenseCount: 6, totalExpenseAmount: 1200, averageExpenseAmount: 200,
    highestExpenseAmount: 500, lowestExpenseAmount: 50
  });
  assert.deepEqual(result.statusSummary, {
    pending: { count: 3, amount: 350, percentage: 50 },
    approved: { count: 2, amount: 700, percentage: 33.33 },
    rejected: { count: 1, amount: 150, percentage: 16.67 }
  });
  assert.deepEqual(result.financialMetrics, {
    pendingAmount: 350, approvedAmount: 700, rejectedAmount: 150
  });
  assert.deepEqual(result.filters, {
    startDate: null, endDate: null, department: null, employeeId: null, category: null, status: null
  });
});

test('financial summary aggregates all required amount metrics in MongoDB', async () => {
  const getPipeline = mockAggregate([]);
  await getFinancialSummaryReport({});
  const group = getPipeline().find((stage) => stage.$group).$group;
  assert.deepEqual(group.totalExpenseCount, { $sum: 1 });
  assert.deepEqual(group.totalExpenseAmount, { $sum: '$amount' });
  assert.deepEqual(group.averageExpenseAmount, { $avg: '$amount' });
  assert.deepEqual(group.highestExpenseAmount, { $max: '$amount' });
  assert.deepEqual(group.lowestExpenseAmount, { $min: '$amount' });
  for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
    const prefix = status.toLowerCase();
    assert.deepEqual(group[`${prefix}ExpenseCount`].$sum.$cond[0], { $eq: ['$status', status] });
    assert.equal(group[`${prefix}ExpenseAmount`].$sum.$cond[1], '$amount');
  }
});

test('status filter and combined filters are applied before all metrics are grouped', async () => {
  const getPipeline = mockAggregate([{
    totalExpenseCount: 2, totalExpenseAmount: 300, averageExpenseAmount: 150,
    highestExpenseAmount: 200, lowestExpenseAmount: 100,
    pendingExpenseCount: 0, pendingExpenseAmount: 0,
    approvedExpenseCount: 2, approvedExpenseAmount: 300,
    rejectedExpenseCount: 0, rejectedExpenseAmount: 0
  }]);
  const result = await getFinancialSummaryReport(financialSummaryQuerySchema.parse({ status: 'APPROVED' }));
  assert.equal(getPipeline()[0].$match.status, 'APPROVED');
  assert.equal(result.statusSummary.approved.percentage, 100);
  assert.equal(result.statusSummary.pending.percentage, 0);
});

test('empty matching data safely returns zeros and zero percentages', async () => {
  mockAggregate([]);
  const result = await getFinancialSummaryReport({});
  assert.deepEqual(result, {
    overall: {
      totalExpenseCount: 0, totalExpenseAmount: 0, averageExpenseAmount: 0,
      highestExpenseAmount: 0, lowestExpenseAmount: 0
    },
    statusSummary: {
      pending: { count: 0, amount: 0, percentage: 0 },
      approved: { count: 0, amount: 0, percentage: 0 },
      rejected: { count: 0, amount: 0, percentage: 0 }
    },
    financialMetrics: { pendingAmount: 0, approvedAmount: 0, rejectedAmount: 0 },
    filters: { startDate: null, endDate: null, department: null, employeeId: null, category: null, status: null }
  });
});

test('financial summary aggregation is read-only', async () => {
  const getPipeline = mockAggregate([]);
  await getFinancialSummaryReport({});
  assert.equal(getPipeline().some((stage) => stage.$out || stage.$merge), false);
});
