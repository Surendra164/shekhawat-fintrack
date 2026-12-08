import test from 'node:test';
import assert from 'node:assert/strict';
import { generateText } from '../src/integrations/gemini/geminiService.js';
import { getGeminiClient } from '../src/integrations/gemini/geminiClient.js';
import { getGeminiConfig } from '../src/integrations/gemini/geminiConfig.js';
import { env } from '../src/config/env.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

function mockClient(responseOrError, capture) {
  return {
    models: {
      async generateContent(request) {
        capture.request = request;
        if (responseOrError instanceof Error) throw responseOrError;
        return responseOrError;
      }
    }
  };
}

test('generateText sends bounded conservative config and trims returned text', async () => {
  const capture = {};
  const result = await generateText('  Say hello  ', {
    client: mockClient({ text: '  Hello.  ' }, capture),
    maxOutputTokens: 50_000
  });

  assert.equal(result, 'Hello.');
  assert.equal(capture.request.contents, '  Say hello  ');
  assert.equal(capture.request.config.temperature, 0.2);
  assert.equal(capture.request.config.maxOutputTokens, getGeminiConfig().maxOutputTokens);
  assert.equal(capture.request.config.httpOptions.retryOptions.attempts, 1);
});

test('Gemini output and prompt limits are server-configured and reject oversized input before the SDK call', async () => {
  const capture = {};
  const configured = getGeminiConfig();
  assert.ok(configured.model);
  assert.ok(Number.isInteger(configured.maxOutputTokens));
  assert.ok(Number.isInteger(configured.maxPromptCharacters));
  const oversized = 'x'.repeat(configured.maxPromptCharacters + 1);
  await assert.rejects(generateText(oversized, { client: mockClient({ text: 'never' }, capture) }), {
    statusCode: 400,
    message: 'The text prompt exceeds the maximum allowed length.'
  });
  assert.equal(capture.request, undefined);
});

test('server GEMINI_MODEL configuration takes precedence over the default model', () => {
  const originalModel = env.geminiModel;
  try {
    env.geminiModel = 'configured-test-model';
    assert.equal(getGeminiConfig().model, 'configured-test-model');
  } finally {
    env.geminiModel = originalModel;
  }
});

test('generateText rejects empty prompts and empty or blocked responses safely', async () => {
  await assert.rejects(generateText(' ', { client: mockClient({ text: '' }, {}) }), {
    statusCode: 400,
    message: 'A non-empty text prompt is required.'
  });
  await assert.rejects(generateText('hello', {
    client: mockClient({ promptFeedback: { blockReason: 'SAFETY' } }, {})
  }), { statusCode: 502, message: 'Gemini blocked the request. Rephrase the prompt and try again.' });
});

test('generateText maps provider failures without returning raw provider text', async () => {
  let providerError;
  providerError = Object.assign(new Error('secret provider diagnostic'), { status: 429, name: 'ApiError' });
  await assert.rejects(generateText('hello', {
    client: mockClient(providerError, {})
  }), (error) => error.statusCode === 429
    && error.message.includes('quota is exhausted')
    && !error.message.includes('secret provider diagnostic')
    && error.geminiDiagnostics.classification === 'quota/rate limit'
    && error.geminiDiagnostics.status === 429);
});

test('generateText classifies safe provider diagnostics from SDK name and status only', async () => {
  const cases = [
    [{ name: 'AuthenticationError', status: 401 }, 'authentication', 401],
    [{ name: 'ApiError', status: 404 }, 'model unavailable', 404],
    [{ name: 'ApiError', status: 429 }, 'quota/rate limit', 429],
    [{ name: 'ApiError', status: 503 }, 'provider unavailable', 503],
    [{ name: 'TimeoutError', code: 'ETIMEDOUT' }, 'timeout', null],
    [{ name: 'TypeError', cause: Object.assign(new AggregateError([]), { code: 'EACCES' }) }, 'network', null],
    [{ name: 'FetchError', code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, 'secure connection', null],
    [{ name: 'NetworkError' }, 'network', null],
    [{ name: 'TypeError' }, 'network', null],
    [{ name: 'ApiError', status: 400 }, 'unknown', 400]
  ];

  for (const [fields, classification, status] of cases) {
    const providerError = Object.assign(new Error('sensitive provider detail'), fields);
    await assert.rejects(generateText('hello', {
      client: mockClient(providerError, {})
    }), (error) => error.geminiDiagnostics.classification === classification
      && error.geminiDiagnostics.status === status
      && !error.message.includes('sensitive provider detail'));
  }
});

test('missing Gemini configuration returns a controlled error without initializing the SDK', async () => {
  const originalApiKey = env.geminiApiKey;
  env.geminiApiKey = undefined;
  try {
    await assert.rejects(getGeminiClient(), {
      statusCode: 503,
      message: 'Gemini is not configured. Set GEMINI_API_KEY on the server.'
    });
    await assert.rejects(generateText('minimal request'), {
      statusCode: 503,
      message: 'Gemini is not configured. Set GEMINI_API_KEY on the server.'
    });
  } finally {
    env.geminiApiKey = originalApiKey;
  }
});

test('safe Gemini application errors do not expose provider credentials, raw details, or stack traces', () => {
  const rawCredential = 'not-a-real-provider-credential';
  const error = Object.assign(new Error('Gemini is temporarily unavailable. Try again later.'), {
    statusCode: 503,
    cause: new Error(rawCredential),
    stack: `private stack ${rawCredential}`
  });
  let response;
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { response = body; return this; }
  };
  errorHandler(error, {}, res, () => {});
  const serialized = JSON.stringify(response);
  assert.equal(res.statusCode, 503);
  assert.equal(serialized.includes(rawCredential), false);
  assert.equal(serialized.includes('private stack'), false);
  assert.equal(response.message, 'Gemini is temporarily unavailable. Try again later.');
});
