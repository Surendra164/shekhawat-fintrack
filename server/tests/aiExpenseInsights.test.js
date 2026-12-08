import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { getExpenseInsights, resolveInsightPeriod } from '../src/services/aiExpenseInsightsService.js';
import { aiExpenseInsightsQuerySchema } from '../src/validators/aiExpenseInsightsValidator.js';
import { ROLES } from '../src/constants/roles.js';
import aiRoutes from '../src/routes/aiRoutes.js';
import { aiExpenseInsightsRateLimit } from '../src/middleware/aiRateLimit.js';
import { env } from '../src/config/env.js';

const summary = (overrides = {}) => ({
  totalExpenseCount: 4, totalExpenseAmount: 400,
  approvedExpenseCount: 2, approvedExpenseAmount: 220,
  pendingExpenseCount: 1, pendingExpenseAmount: 100,
  rejectedExpenseCount: 1, rejectedExpenseAmount: 80,
  averageExpenseAmount: 100,
  ...overrides
});

function analyticsFor({ current = summary(), previous = summary(), calls = [] } = {}) {
  const months = Array.from({ length: 12 }, (_, index) => ({
    year: 2026, month: index + 1,
    monthName: new Date(Date.UTC(2026, index, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }),
    totalExpenseCount: index === 10 ? 4 : 0,
    totalExpenseAmount: index === 10 ? 400 : 0,
    approvedAmount: index === 10 ? 220 : 0,
    pendingAmount: index === 10 ? 100 : 0,
    rejectedAmount: index === 10 ? 80 : 0
  }));
  return {
    getExpenseSummary: async (user, query) => {
      calls.push({ kind: 'summary', user, query });
      return query.startDate.getUTCMonth() === 10 ? current : previous;
    },
    getExpenseCategoriesAnalytics: async (user, query) => {
      calls.push({ kind: 'categories', user, query });
      return { categories: [
        { category: 'TRAVEL', expenseCount: 2, totalAmount: 300, percentageOfTotal: 75 },
        { category: 'FOOD', expenseCount: 2, totalAmount: 100, percentageOfTotal: 25 }
      ] };
    },
    getMonthlyExpenseAnalytics: async (user, query) => {
      calls.push({ kind: 'monthly', user, query });
      return { year: query.year, months };
    }
  };
}

function validAI() {
  return JSON.stringify({
    overallSummary: 'Spending is distributed across the recorded categories.',
    keyObservations: ['Approved and pending records both contribute to the period totals.'],
    categoryInsights: ['Travel is the largest category in the aggregated records.'],
    monthlyTrendInsights: ['The current period contains recorded activity for review.'],
    unusualPatternsForReview: [],
    costSavingSuggestions: ['Compare planned travel options before submitting future expenses.'],
    recommendations: ['Review category totals alongside the original expense records.']
  });
}

test('period query accepts supported periods and rejects unknown or extra fields', () => {
  assert.equal(aiExpenseInsightsQuerySchema.safeParse({ period: 'last-3-months' }).success, true);
  assert.equal(aiExpenseInsightsQuerySchema.safeParse({}).data.period, 'current-month');
  assert.equal(aiExpenseInsightsQuerySchema.safeParse({ period: 'all-time' }).success, false);
  assert.equal(aiExpenseInsightsQuerySchema.safeParse({ period: 'current-month', userId: 'other' }).success, false);
});

test('insight route is authenticated and explicitly allows only USER, MANAGER, and ADMIN roles', () => {
  const route = aiRoutes.stack.find((layer) => layer.route?.path === '/expense-insights')?.route;
  assert.ok(route?.methods.get);
  assert.equal(route.stack.length, 5);
  const authorize = route.stack[1].handle;
  for (const role of [ROLES.USER, ROLES.MANAGER, ROLES.ADMIN]) {
    let passed = false;
    authorize({ user: { role } }, {}, (error) => { assert.equal(error, undefined); passed = true; });
    assert.equal(passed, true);
  }
  let denied;
  authorize({ user: { role: 'OTHER' } }, {}, (error) => { denied = error; });
  assert.equal(denied.statusCode, 403);
  let unauthenticated;
  authorize({}, {}, (error) => { unauthenticated = error; });
  assert.equal(unauthenticated.statusCode, 401);
});

test('financial year follows April to March in UTC and unsupported period is rejected', () => {
  const ranges = resolveInsightPeriod('financial-year', new Date('2026-02-12T20:00:00Z'));
  assert.equal(ranges.current.startDate.toISOString(), '2025-04-01T00:00:00.000Z');
  assert.equal(ranges.current.endDate.toISOString(), '2026-02-12T00:00:00.000Z');
  assert.equal(ranges.previous.startDate.toISOString(), '2024-04-01T00:00:00.000Z');
  const julyYear = resolveInsightPeriod('financial-year', new Date('2026-06-12T18:00:00Z'), 7);
  assert.equal(julyYear.current.startDate.toISOString(), '2025-07-01T00:00:00.000Z');
  assert.equal(julyYear.current.endDate.toISOString(), '2026-06-12T00:00:00.000Z');
  assert.equal(julyYear.previous.startDate.toISOString(), '2024-07-01T00:00:00.000Z');
  assert.throws(() => resolveInsightPeriod('unsupported', new Date()), { statusCode: 400 });
});

test('analytics always receives the authenticated user; USER scope remains isolated', async () => {
  const firstUser = { id: 'employee-a', role: ROLES.USER };
  const secondUser = { id: 'employee-b', role: ROLES.USER };
  const calls = [];
  let generations = 0;
  const analytics = analyticsFor({ calls });
  const generate = async () => { generations += 1; return validAI(); };
  const now = new Date('2026-11-20T12:00:00Z');

  await getExpenseInsights(firstUser, 'current-month', { analyticsServices: analytics, generate, now });
  await getExpenseInsights(secondUser, 'current-month', { analyticsServices: analytics, generate, now });
  assert.ok(calls.length > 0 && calls.every(({ user }) => user === firstUser || user === secondUser));
  assert.ok(calls.some(({ user }) => user === firstUser));
  assert.ok(calls.some(({ user }) => user === secondUser));
  assert.equal(generations, 2);
});

test('MANAGER and ADMIN data scopes follow the existing analytics role contract', async () => {
  for (const role of [ROLES.MANAGER, ROLES.ADMIN]) {
    const user = { id: `${role.toLowerCase()}-actor`, role };
    const calls = [];
    await getExpenseInsights(user, 'current-month', {
      analyticsServices: analyticsFor({ calls }), generate: async () => validAI(),
      now: new Date(role === ROLES.ADMIN ? '2026-11-21T00:00:00Z' : '2026-11-22T00:00:00Z')
    });
    assert.ok(calls.length > 0 && calls.every(({ user: passedUser }) => passedUser === user));
    assert.ok(calls.some(({ user: passedUser }) => passedUser.role === role));
  }
});

test('backend facts contain correct aggregates and Gemini receives only aggregate data', async () => {
  let capturedPrompt;
  let options;
  const user = { id: 'factual-user', role: ROLES.USER };
  const result = await getExpenseInsights(user, 'current-month', {
    analyticsServices: analyticsFor(), now: new Date('2026-11-23T00:00:00Z'),
    generate: async (prompt, requestOptions) => { capturedPrompt = prompt; options = requestOptions; return validAI(); }
  });
  assert.equal(result.facts.current.approvedExpenseAmount, 220);
  assert.equal(result.facts.changes.total.amountChange, 0);
  assert.equal(result.facts.highestSpendingCategories[0].category, 'TRAVEL');
  assert.equal(result.facts.monthly.length, 1);
  assert.equal(result.aiInsights.overallSummary.startsWith('Spending'), true);
  assert.equal(options.maxOutputTokens, 700);
  assert.equal(options.responseMimeType, 'application/json');
  assert.equal(capturedPrompt.includes(user.id), false);
  assert.equal(capturedPrompt.includes('password'), false);
  const promptInstructions = capturedPrompt.split('Aggregated facts:')[0];
  assert.equal(/\d|[%\p{Sc}]/u.test(promptInstructions), false);
  assert.equal(/\b(fraud|fraudulent|misconduct|dishonesty|criminal)\b/i.test(promptInstructions), false);
});

test('empty expense periods skip Gemini and return zero facts', async () => {
  let calls = 0;
  const zero = summary({ totalExpenseCount: 0, totalExpenseAmount: 0, approvedExpenseCount: 0, approvedExpenseAmount: 0,
    pendingExpenseCount: 0, pendingExpenseAmount: 0, rejectedExpenseCount: 0, rejectedExpenseAmount: 0 });
  const result = await getExpenseInsights({ id: 'empty-user', role: ROLES.USER }, 'current-month', {
    analyticsServices: analyticsFor({ current: zero, previous: zero }),
    generate: async () => { calls += 1; return validAI(); }, now: new Date('2026-11-24T00:00:00Z')
  });
  assert.equal(calls, 0);
  assert.equal(result.facts.current.totalExpenseCount, 0);
  assert.deepEqual(result.aiInsights.keyObservations, []);
});

test('malformed or unsupported Gemini JSON becomes a safe application error', async () => {
  const args = { analyticsServices: analyticsFor(), now: new Date('2026-11-25T00:00:00Z') };
  await assert.rejects(getExpenseInsights({ id: 'bad-json', role: ROLES.USER }, 'current-month', {
    ...args, generate: async () => '{invalid'
  }), { statusCode: 502, message: 'AI insights returned an invalid response. Please try again.' });
  await assert.rejects(getExpenseInsights({ id: 'bad-claim', role: ROLES.USER }, 'current-month', {
    ...args, generate: async () => validAI().replace('Travel is the largest', 'Fraud is the largest')
  }), { statusCode: 502 });
});

test('content guard rejects digits, currency symbols, and prohibited terms with field-only diagnostics', async () => {
  const originalEnvironment = env.nodeEnv;
  const originalWarn = console.warn;
  const diagnostics = [];
  env.nodeEnv = 'development';
  console.warn = (message, details) => diagnostics.push({ message, details });
  const cases = [
    { id: 'claim-digit', mutate: (data) => { data.overallSummary = 'Spending changed during 2026 across the categories.'; }, fieldPath: 'overallSummary', category: 'digit' },
    { id: 'claim-currency', mutate: (data) => { data.categoryInsights[0] = 'Travel category uses $ currency notation.'; }, fieldPath: 'categoryInsights[0]', category: 'currency-or-percentage-symbol' },
    { id: 'claim-prohibited', mutate: (data) => { data.recommendations[0] = 'Review unusual activity for possible fraud in the records.'; }, fieldPath: 'recommendations[0]', category: 'prohibited-term' }
  ];
  try {
    for (const testCase of cases) {
      const response = JSON.parse(validAI());
      testCase.mutate(response);
      await assert.rejects(getExpenseInsights({ id: testCase.id, role: ROLES.USER }, 'current-month', {
        analyticsServices: analyticsFor(),
        now: new Date('2026-11-25T00:00:00Z'),
        generate: async () => JSON.stringify(response)
      }), { statusCode: 502, message: 'AI insights contained unsupported claims. Please try again.' });
    }
  } finally {
    env.nodeEnv = originalEnvironment;
    console.warn = originalWarn;
  }
  assert.equal(diagnostics.length, 3);
  for (const [index, testCase] of cases.entries()) {
    assert.deepEqual(diagnostics[index].details, { fieldPath: testCase.fieldPath, category: testCase.category });
  }
  const safeLog = JSON.stringify(diagnostics);
  assert.equal(safeLog.includes('2026'), false);
  assert.equal(safeLog.includes('$500'), false);
  assert.equal(safeLog.includes('possible fraud'), false);
});

test('safe generated prose passes content guard and empty periods still skip generation', async () => {
  const result = await getExpenseInsights({ id: 'valid-content', role: ROLES.USER }, 'current-month', {
    analyticsServices: analyticsFor(),
    now: new Date('2026-11-25T00:00:00Z'),
    generate: async () => validAI()
  });
  assert.equal(result.aiInsights.overallSummary, 'Spending is distributed across the recorded categories.');

  let calls = 0;
  const zero = summary({ totalExpenseCount: 0, totalExpenseAmount: 0, approvedExpenseCount: 0, approvedExpenseAmount: 0,
    pendingExpenseCount: 0, pendingExpenseAmount: 0, rejectedExpenseCount: 0, rejectedExpenseAmount: 0 });
  const empty = await getExpenseInsights({ id: 'empty-content', role: ROLES.USER }, 'current-month', {
    analyticsServices: analyticsFor({ current: zero, previous: zero }),
    now: new Date('2026-11-25T00:00:00Z'),
    generate: async () => { calls += 1; return validAI(); }
  });
  assert.equal(calls, 0);
  assert.deepEqual(empty.aiInsights.keyObservations, []);
});

test('provider errors remain controlled and identical scoped datasets reuse generated insights', async () => {
  const now = new Date('2026-11-26T00:00:00Z');
  const user = { id: 'cache-user', role: ROLES.USER };
  let count = 0;
  const analytics = analyticsFor();
  const generate = async () => { count += 1; return validAI(); };
  const first = await getExpenseInsights(user, 'current-month', { analyticsServices: analytics, generate, now });
  const second = await getExpenseInsights(user, 'current-month', { analyticsServices: analytics, generate, now });
  assert.equal(count, 1);
  assert.deepEqual(second, first);

  await assert.rejects(getExpenseInsights({ id: 'provider-error', role: ROLES.USER }, 'current-month', {
    analyticsServices: analytics, now: new Date('2026-11-27T00:00:00Z'),
    generate: async () => { throw Object.assign(new Error('Gemini is temporarily unavailable. Try again later.'), { statusCode: 503 }); }
  }), { statusCode: 503, message: 'Gemini is temporarily unavailable. Try again later.' });
});

test('insight cache expires and concurrent identical generation requests are coalesced', async () => {
  const cacheStore = new Map();
  const inFlightStore = new Map();
  const now = new Date('2026-12-01T00:00:00Z');
  const user = { id: 'insight-expiration-owner', role: ROLES.USER };
  let clock = 10_000;
  let calls = 0;
  const options = {
    analyticsServices: analyticsFor(), cacheStore, inFlightStore, cacheNow: () => clock, now,
    generate: async () => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 10)); return validAI(); }
  };
  const [first, simultaneous] = await Promise.all([
    getExpenseInsights(user, 'current-month', options),
    getExpenseInsights(user, 'current-month', options)
  ]);
  assert.deepEqual(simultaneous, first);
  assert.equal(calls, 1);
  await getExpenseInsights(user, 'current-month', options);
  assert.equal(calls, 1);
  clock += 10 * 60 * 1000 + 1;
  await getExpenseInsights(user, 'current-month', options);
  assert.equal(calls, 2);
});

test('insight endpoint limiter allows five requests and blocks the sixth for one authenticated user', async (context) => {
  const app = express();
  app.get('/limited', (req, _res, next) => { req.user = { id: 'insight-rate-test-user' }; next(); }, aiExpenseInsightsRateLimit, (_req, res) => res.sendStatus(200));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();
  const statuses = [];
  for (let index = 0; index < 6; index += 1) {
    const response = await fetch(`http://127.0.0.1:${address.port}/limited`);
    statuses.push(response.status);
    await response.arrayBuffer();
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
});
