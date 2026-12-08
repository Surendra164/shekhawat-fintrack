import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import aiRoutes from '../src/routes/aiRoutes.js';
import { aiExpenseEstimateRateLimit } from '../src/middleware/aiRateLimit.js';
import { estimateExpenseBudget } from '../src/services/aiExpenseEstimateService.js';

const trip = {
  originCity: 'Jaipur',
  destinationCity: 'Mumbai',
  startDate: '2027-03-10',
  endDate: '2027-03-12',
  travellers: 2,
  hotelCategory: 'Standard',
  travelMode: 'Train',
  currency: 'INR'
};

function validEstimate(overrides = {}) {
  const { currency: _currency, ...tripDetails } = trip;
  return {
    currency: 'INR',
    tripDetails: { ...tripDetails, nights: 2, days: 3 },
    accommodationEstimate: {
      nightlyCostPerTraveller: { minimum: 100, typical: 120, maximum: 150 },
      totalCost: { minimum: 400, typical: 480, maximum: 600 }
    },
    transportEstimate: {
      totalCost: { minimum: 100, typical: 120, maximum: 150 },
      breakdown: [{ item: 'Round-trip rail fare', cost: { minimum: 100, typical: 120, maximum: 150 } }]
    },
    foodEstimate: {
      dailyAllowancePerTraveller: { minimum: 20, typical: 25, maximum: 30 },
      totalCost: { minimum: 120, typical: 150, maximum: 180 }
    },
    localTransportEstimate: { totalCost: { minimum: 50, typical: 70, maximum: 90 } },
    miscellaneousEstimate: { totalCost: { minimum: 30, typical: 40, maximum: 50 } },
    minimumTotal: 700,
    typicalTotal: 860,
    maximumTotal: 1070,
    suggestions: ['Book transport early to compare advance fares.', 'Choose lodging near your planned work locations.', 'Keep a daily meal limit and use local options.'],
    assumptions: ['Transport estimate assumes a return journey.', 'Accommodation is estimated per traveller and per night.'],
    disclaimer: 'Approximate estimates only, not live prices.' ,
    ...overrides
  };
}

test('estimateExpenseBudget requests constrained JSON and returns a validated safe estimate', async () => {
  let captured;
  const estimate = await estimateExpenseBudget(trip, {
    scope: { role: 'USER', userId: 'estimate-service-test' },
    generate: async (prompt, options) => {
      captured = { prompt, options };
      return JSON.stringify(validEstimate());
    }
  });

  assert.equal(captured.options.responseMimeType, 'application/json');
  assert.equal(captured.options.maxOutputTokens, 900);
  assert.equal(captured.prompt.includes('employeeEmail'), false);
  assert.equal(estimate.typicalTotal, 860);
  assert.equal(estimate.disclaimer.includes('not live hotel or transport pricing'), true);
});

test('estimateExpenseBudget rejects malformed, incomplete, or inconsistent generated JSON', async () => {
  await assert.rejects(estimateExpenseBudget(trip, { scope: { userId: 'estimate-malformed' }, generate: async () => '{broken' }), {
    statusCode: 502,
    message: 'The AI returned an invalid estimate format. Please try again.'
  });
  await assert.rejects(estimateExpenseBudget(trip, { scope: { userId: 'estimate-inconsistent' }, generate: async () => JSON.stringify(validEstimate({ typicalTotal: 1 })) }), {
    statusCode: 502,
    message: 'The AI returned an internally inconsistent estimate. Please try again.'
  });
  await assert.rejects(estimateExpenseBudget(trip, { scope: { userId: 'estimate-infinite' }, generate: async () => JSON.stringify(validEstimate({ typicalTotal: Number.POSITIVE_INFINITY })) }), {
    statusCode: 502,
    message: 'The AI returned an incomplete or invalid estimate. Please try again.'
  });
});

test('simultaneous identical estimate requests share one Gemini generation', async () => {
  let calls = 0;
  const generate = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return JSON.stringify(validEstimate());
  };
  const [first, second] = await Promise.all([
    estimateExpenseBudget(trip, { scope: { role: 'USER', userId: 'coalesced-estimate' }, generate }),
    estimateExpenseBudget(trip, { scope: { role: 'USER', userId: 'coalesced-estimate' }, generate })
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(first, second);
});

test('estimate cache is scoped per user, expires, and does not cache failed generations', async () => {
  const cacheStore = new Map();
  const inFlightStore = new Map();
  let time = 1_000;
  let calls = 0;
  const options = {
    cacheStore, inFlightStore, nowMs: () => time,
    generate: async () => { calls += 1; return JSON.stringify(validEstimate()); }
  };
  const scope = { role: 'USER', userId: 'cache-owner-a' };
  await estimateExpenseBudget(trip, { ...options, scope });
  await estimateExpenseBudget(trip, { ...options, scope });
  assert.equal(calls, 1);
  await estimateExpenseBudget(trip, { ...options, scope: { ...scope, userId: 'cache-owner-b' } });
  assert.equal(calls, 2);
  time += 5 * 60 * 1000 + 1;
  await estimateExpenseBudget(trip, { ...options, scope });
  assert.equal(calls, 3);

  const failureScope = { role: 'USER', userId: 'uncached-failure' };
  await assert.rejects(estimateExpenseBudget(trip, {
    ...options, scope: failureScope, generate: async () => { throw new Error('safe test failure'); }
  }), /safe test failure/);
  await estimateExpenseBudget(trip, { ...options, scope: failureScope });
  assert.equal(calls, 4);
});

test('estimate endpoint validates before its per-user limiter and allows five requests per 15 minutes', async (context) => {
  const route = aiRoutes.stack.find((layer) => layer.route?.path === '/expense-estimate')?.route;
  assert.ok(route);
  assert.equal(route.stack[3].handle, aiExpenseEstimateRateLimit);
  assert.equal(route.stack.length, 5);

  const app = express();
  let controllerCalls = 0;
  app.use(express.json());
  app.post('/estimate', (req, _res, next) => { req.user = { id: 'estimate-rate-test-user' }; next(); },
    route.stack[2].handle, aiExpenseEstimateRateLimit, (_req, res) => { controllerCalls += 1; res.sendStatus(200); });
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const endpoint = `http://127.0.0.1:${server.address().port}/estimate`;
  const invalid = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ originCity: 'Jaipur' }) });
  assert.equal(invalid.status, 400);
  assert.equal(controllerCalls, 0);

  const statuses = [];
  for (let index = 0; index < 6; index += 1) {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(trip) });
    statuses.push(response.status);
    await response.arrayBuffer();
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
  assert.equal(controllerCalls, 5);
});
