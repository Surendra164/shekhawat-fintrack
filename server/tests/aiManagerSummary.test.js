import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import aiRoutes from '../src/routes/aiRoutes.js';
import { ROLES } from '../src/constants/roles.js';
import { aiManagerSummaryRateLimit } from '../src/middleware/aiRateLimit.js';
import { aiManagerSummaryBodySchema } from '../src/validators/aiManagerSummaryValidator.js';
import { generateManagerSummary } from '../src/services/aiManagerSummaryService.js';

const financial = (amount, count) => ({
  overall: { totalExpenseCount: count, totalExpenseAmount: amount, averageExpenseAmount: count ? amount / count : 0, highestExpenseAmount: count ? amount : 0, lowestExpenseAmount: count ? amount : 0 },
  statusSummary: {
    approved: { count: count, amount, percentage: count ? 100 : 0 },
    pending: { count: 0, amount: 0, percentage: 0 },
    rejected: { count: 0, amount: 0, percentage: 0 }
  }
});

function reports({ current = true, calls = [] } = {}) {
  const months = [{ year: 2026, month: 11, monthName: 'November', totalExpenseCount: current ? 2 : 1,
    totalExpenseAmount: current ? 200 : 50, approvedExpenseCount: current ? 2 : 1,
    approvedExpenseAmount: current ? 200 : 50, pendingExpenseCount: 0, pendingExpenseAmount: 0,
    rejectedExpenseCount: 0, rejectedExpenseAmount: 0 }];
  const isCurrent = (query) => query.startDate.getUTCMonth() === 10;
  const amountFor = (query) => !current ? 0 : isCurrent(query) ? 200 : 50;
  const countFor = (query) => amountFor(query) === 0 ? 0 : isCurrent(query) ? 2 : 1;

  return {
    getFinancialSummaryReport: async (query) => {
      calls.push(['financial', query]);
      return financial(amountFor(query), countFor(query));
    },
    getExpenseCategoriesAnalytics: async (user, query) => {
      calls.push(['categories', user, query]);
      const amount = amountFor(query);
      return { categories: [
        ...(amount > 0 ? [
          { category: 'TRAVEL', expenseCount: countFor(query), totalAmount: amount * 0.75, percentageOfTotal: 75 },
          { category: 'FOOD', expenseCount: 1, totalAmount: amount * 0.25, percentageOfTotal: 25 }
        ] : [])
      ] };
    },
    getMonthlyExpenseReport: async (query) => {
      calls.push(['monthly', query]);
      return { months: amountFor(query) > 0 ? [
        { ...months[0], ...(isCurrent(query) ? {} : { month: 10, monthName: 'October', totalExpenseCount: 1, totalExpenseAmount: 50, approvedExpenseAmount: 50 }) }
      ] : [] };
    },
    getDepartmentExpenseReport: async (query) => {
      calls.push(['departments', query]);
      const amount = amountFor(query);
      const count = countFor(query);
      return { departments: [{ department: 'Finance', employeeCount: 2, totalExpenseCount: count,
        totalExpenseAmount: amount, approvedExpenseCount: count, approvedExpenseAmount: amount,
        pendingExpenseCount: 0, pendingExpenseAmount: 0, rejectedExpenseCount: 0, rejectedExpenseAmount: 0 }],
      pagination: { totalItems: 1, totalPages: 1 } };
    },
    getEmployeeExpenseReport: async (query) => {
      calls.push(['employees', query]);
      return { employees: [{ employee: { fullName: 'Private Employee', employeeId: 'SECRET-ID' }, totalExpenseCount: countFor(query),
        totalExpenseAmount: amountFor(query), approvedExpenseCount: countFor(query), approvedExpenseAmount: amountFor(query), pendingExpenseCount: 0,
        pendingExpenseAmount: 0, rejectedExpenseCount: 0, rejectedExpenseAmount: 0 }],
      pagination: { totalItems: 1, totalPages: 1 } };
    }
  };
}

const validSummary = () => JSON.stringify({
  executiveSummary: 'Expense activity is concentrated in the leading reported category.',
  overallExpenseObservations: ['Recorded spending spans multiple review statuses.'],
  departmentObservations: ['Finance represents the reported department activity.'],
  majorSpendingCategories: ['TRAVEL'],
  pendingApprovalObservations: ['Review the pending queue against existing policy.'],
  unusualPatternsForHumanReview: [],
  costSavingOpportunities: ['Compare recurring travel arrangements for potential savings.'],
  managementRecommendations: ['Review the report alongside source records before acting.'],
  importantLimitations: ['These historical aggregates do not include a stored currency code.']
});

test('summary route requires authentication and allows Manager and Admin, rejecting User', () => {
  const route = aiRoutes.stack.find((layer) => layer.route?.path === '/manager-summary')?.route;
  assert.ok(route?.methods.post);
  assert.equal(route.stack.length, 5);
  const authorize = route.stack[1].handle;
  for (const role of [ROLES.MANAGER, ROLES.ADMIN]) {
    let passed = false;
    authorize({ user: { role } }, {}, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
  let denied;
  authorize({ user: { role: ROLES.USER } }, {}, (error) => { denied = error; });
  assert.equal(denied.statusCode, 403);
  let unauthenticated;
  authorize({}, {}, (error) => { unauthenticated = error; });
  assert.equal(unauthenticated.statusCode, 401);
});

test('summary period body accepts only supported periods and rejects client identities', () => {
  assert.equal(aiManagerSummaryBodySchema.safeParse({ period: 'financial-year' }).success, true);
  assert.equal(aiManagerSummaryBodySchema.safeParse({}).data.period, 'current-month');
  assert.equal(aiManagerSummaryBodySchema.safeParse({ period: 'year-to-date' }).success, false);
  assert.equal(aiManagerSummaryBodySchema.safeParse({ period: 'current-month', userId: 'other' }).success, false);
});

test('Manager and Admin generate backend-calculated, validated summaries with anonymous employee facts', async () => {
  const reportsData = reports();
  let prompt;
  let generationOptions;
  const serviceSet = reportsData;
  const manager = await generateManagerSummary({ id: 'manager-1', role: ROLES.MANAGER }, 'current-month', {
    services: serviceSet, now: new Date('2026-11-28T12:00:00Z'),
    generate: async (value, options) => { prompt = value; generationOptions = options; return validSummary(); }
  });
  assert.equal(manager.facts.current.totalExpenseAmount, 200);
  assert.equal(manager.facts.current.pending.count, 0);
  assert.equal(manager.facts.categories[0].category, 'TRAVEL');
  assert.equal(manager.facts.departments[0].department, 'Finance');
  assert.equal(manager.facts.anonymousEmployeeSpending[0].rank, 1);
  assert.equal(JSON.stringify(manager).includes('Private Employee'), false);
  assert.equal(JSON.stringify(manager).includes('SECRET-ID'), false);
  assert.equal(prompt.includes('Private Employee'), false);
  assert.equal(prompt.includes('SECRET-ID'), false);
  assert.equal(generationOptions.maxOutputTokens, 800);
  assert.equal(generationOptions.responseMimeType, 'application/json');

  const admin = await generateManagerSummary({ id: 'admin-1', role: ROLES.ADMIN }, 'previous-month', {
    services: reports(), now: new Date('2026-11-28T12:00:00Z'), generate: async () => validSummary()
  });
  assert.equal(admin.aiSummary.executiveSummary.startsWith('Expense'), true);
});

test('USER access is rejected before querying reporting services', async () => {
  let calls = 0;
  const services = Object.fromEntries(['getFinancialSummaryReport', 'getMonthlyExpenseReport', 'getDepartmentExpenseReport',
    'getEmployeeExpenseReport', 'getExpenseCategoriesAnalytics'].map((name) => [name, async () => { calls += 1; }]));
  await assert.rejects(generateManagerSummary({ id: 'user', role: ROLES.USER }, 'current-month', { services }), { statusCode: 403 });
  assert.equal(calls, 0);
});

test('empty datasets preserve zero and unavailable information and skip Gemini', async () => {
  let geminiCalls = 0;
  const emptyServices = {
    getFinancialSummaryReport: async () => financial(0, 0),
    getExpenseCategoriesAnalytics: async () => ({ categories: [] }),
    getMonthlyExpenseReport: async () => ({ months: [] }),
    getDepartmentExpenseReport: async () => ({ departments: [], pagination: { totalItems: 0, totalPages: 0 } }),
    getEmployeeExpenseReport: async () => ({ employees: [], pagination: { totalItems: 0, totalPages: 0 } })
  };
  const result = await generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', {
    services: emptyServices, now: new Date('2026-11-28T12:00:00Z'), generate: async () => { geminiCalls += 1; return validSummary(); }
  });
  assert.equal(geminiCalls, 0);
  assert.equal(result.facts.current.totalExpenseCount, 0);
  assert.equal(result.facts.dataAvailability.currentPeriodHasExpenses, false);
  assert.equal(result.aiSummary.importantLimitations.length > 0, true);
});

test('malformed, unsupported, or provider-failed Gemini output is safely rejected', async () => {
  const options = { services: reports(), now: new Date('2026-11-29T12:00:00Z') };
  await assert.rejects(generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', {
    ...options, generate: async () => 'not-json'
  }), { statusCode: 502, message: 'The AI returned an invalid manager summary format. Please try again.' });
  await assert.rejects(generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', {
    ...options, generate: async () => validSummary().replace('TRAVEL', 'FRAUD')
  }), { statusCode: 502 });
  await assert.rejects(generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', {
    ...options, generate: async () => { throw Object.assign(new Error('Gemini is temporarily unavailable. Try again later.'), { statusCode: 503 }); }
  }), { statusCode: 503, message: 'Gemini is temporarily unavailable. Try again later.' });
});

test('cache is isolated between roles and identical same-role report data reuses generated text', async () => {
  let count = 0;
  const now = new Date('2026-11-30T12:00:00Z');
  const generate = async () => { count += 1; return validSummary(); };
  await generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', { services: reports(), now, generate });
  await generateManagerSummary({ role: ROLES.MANAGER }, 'current-month', { services: reports(), now, generate });
  await generateManagerSummary({ role: ROLES.ADMIN }, 'current-month', { services: reports(), now, generate });
  assert.equal(count, 2);
});

test('manager summary cache expires and simultaneous identical requests share one generation', async () => {
  const cacheStore = new Map();
  const inFlightStore = new Map();
  const user = { role: ROLES.MANAGER };
  const now = new Date('2026-12-02T12:00:00Z');
  let clock = 500;
  let calls = 0;
  const options = {
    services: reports(), cacheStore, inFlightStore, cacheNow: () => clock, now,
    generate: async () => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 10)); return validSummary(); }
  };
  const [first, simultaneous] = await Promise.all([
    generateManagerSummary(user, 'current-month', options),
    generateManagerSummary(user, 'current-month', options)
  ]);
  assert.deepEqual(simultaneous, first);
  assert.equal(calls, 1);
  await generateManagerSummary(user, 'current-month', options);
  assert.equal(calls, 1);
  clock += 10 * 60 * 1000 + 1;
  await generateManagerSummary(user, 'current-month', options);
  assert.equal(calls, 2);
});

test('manager summary limiter returns 429 after five requests for one authenticated user', async (context) => {
  const app = express();
  app.post('/limited', (req, _res, next) => { req.user = { id: 'manager-summary-rate-test' }; next(); }, aiManagerSummaryRateLimit, (_req, res) => res.sendStatus(200));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  const statuses = [];
  for (let index = 0; index < 6; index += 1) {
    const response = await fetch(`http://127.0.0.1:${address.port}/limited`, { method: 'POST' });
    statuses.push(response.status);
    await response.arrayBuffer();
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
});
