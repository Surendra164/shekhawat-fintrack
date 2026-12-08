import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createApplicationInitializer,
  createInitializationMiddleware
} from '../src/config/initializeApplication.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test('initialization connects and initializes each model before succeeding', async () => {
  const calls = [];
  const initialize = createApplicationInitializer({
    connect: async () => calls.push('connect'),
    modelsToInitialize: [
      { init: async () => calls.push('User') },
      { init: async () => calls.push('Expense') }
    ]
  });

  await initialize();
  assert.deepEqual(calls, ['connect', 'User', 'Expense']);
});

test('concurrent requests wait for one shared initialization', async () => {
  const pending = deferred();
  let connectionCount = 0;
  const initialize = createApplicationInitializer({
    connect: () => {
      connectionCount += 1;
      return pending.promise;
    },
    modelsToInitialize: [{ init: async () => {} }]
  });
  const middleware = createInitializationMiddleware({
    initialize
  });
  const completed = [];
  middleware({}, {}, (error) => completed.push(error ?? 'first'));
  middleware({}, {}, (error) => completed.push(error ?? 'second'));

  await Promise.resolve();
  assert.equal(connectionCount, 1);
  assert.deepEqual(completed, []);
  pending.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(completed, ['first', 'second']);
});

test('successful connection and model initialization are reused across warm calls', async () => {
  let connectionChecks = 0;
  let physicalConnections = 0;
  let connected = false;
  let modelInitializations = 0;
  const initialize = createApplicationInitializer({
    connect: async () => {
      connectionChecks += 1;
      if (!connected) {
        physicalConnections += 1;
        connected = true;
      }
    },
    modelsToInitialize: [{ init: async () => { modelInitializations += 1; } }]
  });

  await Promise.all([initialize(), initialize(), initialize()]);
  await initialize();
  assert.equal(connectionChecks, 4);
  assert.equal(physicalConnections, 1);
  assert.equal(modelInitializations, 1);
});

test('failed initialization is cleared and a later invocation can retry', async () => {
  let attempts = 0;
  const model = { $init: Promise.reject(new Error('index failure')), $caught: true };
  // Avoid an unhandled rejection before init() is called by attaching a handler.
  model.$init.catch(() => {});
  model.init = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('index failure');
  };
  const initialize = createApplicationInitializer({
    connect: async () => {},
    modelsToInitialize: [model]
  });

  await assert.rejects(initialize(), /index failure/);
  assert.equal(model.$init, null);
  assert.equal(model.$caught, false);
  await initialize();
  assert.equal(attempts, 2);
});
