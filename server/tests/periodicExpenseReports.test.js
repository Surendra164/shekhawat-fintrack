import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Expense from '../src/models/Expense.js';
import { ROLES } from '../src/constants/roles.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import {
  monthlyReportQuerySchema,
  yearlyReportQuerySchema
} from '../src/validators/expenseReportValidator.js';
import {
  getMonthlyExpenseReport,
  getYearlyExpenseReport
} from '../src/services/expenseReportService.js';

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

function metrics(overrides = {}) {
  return {
    totalExpenseCount: 3,
    totalExpenseAmount: 600,
    pendingExpenseCount: 1,
    pendingExpenseAmount: 100,
    approvedExpenseCount: 1,
    approvedExpenseAmount: 200,
    rejectedExpenseCount: 1,
    rejectedExpenseAmount: 300,
    ...overrides
  };
}

test('ADMIN and MANAGER may access both reports; USER receives 403 and missing identity receives 401', () => {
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

test('monthly and yearly schemas validate filters, dates, enum values, years, and reject conflicts', () => {
  for (const schema of [monthlyReportQuerySchema, yearlyReportQuerySchema]) {
    assert.equal(schema.safeParse({ year: '2026', department: ' Finance ', employeeId: ' EMP001 ' }).success, true);
    for (const invalid of [
      { year: '26' }, { year: '0000' }, { year: '10000' },
      { startDate: '2026-02-30' },
      { startDate: '2026-12-20', endDate: '2026-12-01' },
      { year: '2026', startDate: '2026-01-01' },
      { year: '2026', endDate: '2026-12-31' },
      { employeeId: ' ' }, { department: ' ' },
      { category: 'UNKNOWN' }, { status: 'UNKNOWN' },
      { userId: 'client-supplied' }, { $where: 'true' }
    ]) assert.equal(schema.safeParse(invalid).success, false);
  }
});

test('monthly aggregation groups by expenseDate in UTC and applies employee and report filters before grouping', async () => {
  const getPipeline = mockAggregate([{
    _id: { year: 2026, month: 3 }, ...metrics()
  }]);
  await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({
    startDate: '2026-03-01', endDate: '2026-03-31',
    department: 'Finance', employeeId: 'EMP001', category: 'TRAVEL', status: 'REJECTED'
  }));
  const pipeline = getPipeline();
  const expenseMatch = pipeline[0].$match;
  assert.equal(expenseMatch.expenseDate.$gte.toISOString(), '2026-03-01T00:00:00.000Z');
  assert.equal(expenseMatch.expenseDate.$lt.toISOString(), '2026-04-01T00:00:00.000Z');
  assert.equal(expenseMatch.category, 'TRAVEL');
  assert.equal(expenseMatch.status, 'REJECTED');
  const userLookup = pipeline[1].$lookup;
  assert.deepEqual(userLookup.pipeline[0].$match.$expr, { $eq: ['$_id', '$$employeeUserId'] });
  assert.equal(userLookup.pipeline[0].$match.department, 'Finance');
  assert.equal(userLookup.pipeline[0].$match.employeeId, 'EMP001');
  assert.deepEqual(userLookup.pipeline[0].$match.role, ROLES.USER);
  assert.deepEqual(pipeline.find((stage) => stage.$group).$group._id, {
    year: { $year: '$expenseDate' }, month: { $month: '$expenseDate' }
  });
  assert.deepEqual(pipeline.find((stage) => stage.$sort).$sort, { '_id.year': 1, '_id.month': 1 });
});

test('yearly aggregation groups by expenseDate and applies filters consistently', async () => {
  const getPipeline = mockAggregate([{ _id: { year: 2025 }, ...metrics() }]);
  await getYearlyExpenseReport(yearlyReportQuerySchema.parse({
    startDate: '2025-01-01', endDate: '2025-12-31', department: 'Finance',
    employeeId: 'EMP001', category: 'FOOD', status: 'APPROVED'
  }));
  const pipeline = getPipeline();
  assert.deepEqual(pipeline.find((stage) => stage.$group).$group._id, { year: { $year: '$expenseDate' } });
  assert.deepEqual(pipeline.find((stage) => stage.$sort).$sort, { '_id.year': 1 });
  assert.equal(pipeline[0].$match.category, 'FOOD');
  assert.equal(pipeline[0].$match.status, 'APPROVED');
  assert.equal(pipeline[1].$lookup.pipeline[0].$match.department, 'Finance');
  assert.equal(pipeline[1].$lookup.pipeline[0].$match.employeeId, 'EMP001');
});

test('status count and amount metrics are aggregated for all statuses', async () => {
  const getPipeline = mockAggregate([]);
  await getYearlyExpenseReport({});
  const group = getPipeline().find((stage) => stage.$group).$group;
  assert.deepEqual(group.totalExpenseCount, { $sum: 1 });
  assert.deepEqual(group.totalExpenseAmount, { $sum: '$amount' });
  for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
    const prefix = status.toLowerCase();
    assert.deepEqual(group[`${prefix}ExpenseCount`].$sum.$cond[0], { $eq: ['$status', status] });
    assert.equal(group[`${prefix}ExpenseAmount`].$sum.$cond[1], '$amount');
  }
});

test('monthly year report returns all 12 months and zero-fills missing months', async () => {
  mockAggregate([{ _id: { year: 2026, month: 3 }, ...metrics() }]);
  const result = await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({ year: '2026' }));
  assert.equal(result.year, 2026);
  assert.equal(result.months.length, 12);
  assert.equal(result.months[0].monthName, 'January');
  assert.equal(result.months[2].totalExpenseCount, 3);
  assert.equal(result.months[1].totalExpenseCount, 0);
  assert.equal(result.months[11].month, 12);
  assert.equal(Object.hasOwn(result.months[2], '_id'), false);
});

test('monthly date range fills only months within the requested range, including zero months', async () => {
  mockAggregate([{ _id: { year: 2026, month: 2 }, ...metrics() }]);
  const result = await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({
    startDate: '2026-01-20', endDate: '2026-03-02'
  }));
  assert.deepEqual(result.months.map(({ year, month }) => [year, month]), [[2026, 1], [2026, 2], [2026, 3]]);
  assert.equal(result.months[0].totalExpenseCount, 0);
  assert.equal(result.months[1].totalExpenseCount, 3);
  assert.equal(result.months[2].totalExpenseCount, 0);
  assert.equal(Object.hasOwn(result, 'year'), false);
});

test('monthly all-history response contains only represented periods in chronological order', async () => {
  mockAggregate([
    { _id: { year: 2024, month: 12 }, ...metrics() },
    { _id: { year: 2026, month: 1 }, ...metrics({ totalExpenseCount: 1 }) }
  ]);
  const result = await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({}));
  assert.deepEqual(result.months.map(({ year, month }) => [year, month]), [[2024, 12], [2026, 1]]);
});

test('yearly year selection and date range zero-fill only known calendar years', async () => {
  mockAggregate([{ _id: { year: 2025 }, ...metrics() }]);
  const byYear = await getYearlyExpenseReport(yearlyReportQuerySchema.parse({ year: '2025' }));
  assert.deepEqual(byYear.years.map(({ year }) => year), [2025]);
  assert.equal(byYear.years[0].totalExpenseCount, 3);

  mockAggregate([{ _id: { year: 2025 }, ...metrics() }]);
  const byRange = await getYearlyExpenseReport(yearlyReportQuerySchema.parse({
    startDate: '2024-06-01', endDate: '2026-02-01'
  }));
  assert.deepEqual(byRange.years.map(({ year }) => year), [2024, 2025, 2026]);
  assert.equal(byRange.years[0].totalExpenseCount, 0);
  assert.equal(byRange.years[1].totalExpenseCount, 3);
  assert.equal(byRange.years[2].totalExpenseCount, 0);
});

test('yearly all-history response contains only years represented by matching expenses', async () => {
  mockAggregate([
    { _id: { year: 2022 }, ...metrics() },
    { _id: { year: 2024 }, ...metrics({ totalExpenseCount: 1 }) }
  ]);
  const result = await getYearlyExpenseReport(yearlyReportQuerySchema.parse({}));
  assert.deepEqual(result.years.map(({ year }) => year), [2022, 2024]);
});

test('monthly and yearly reports return empty arrays for empty all-history results', async () => {
  mockAggregate([]);
  assert.deepEqual(await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({})), { months: [] });
  mockAggregate([]);
  assert.deepEqual(await getYearlyExpenseReport(yearlyReportQuerySchema.parse({})), { years: [] });
});

test('period report aggregation is read-only', async () => {
  const getPipeline = mockAggregate([]);
  await getMonthlyExpenseReport(monthlyReportQuerySchema.parse({ year: '2026' }));
  assert.ok(getPipeline().every((stage) => !stage.$set || !stage.$merge));
  assert.equal(getPipeline().some((stage) => stage.$out || stage.$merge), false);
});
