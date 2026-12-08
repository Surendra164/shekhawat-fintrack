import { getGeminiClient } from '../src/integrations/gemini/geminiClient.js';
import { getGeminiConfig } from '../src/integrations/gemini/geminiConfig.js';
import { isIP } from 'node:net';

const API_HOST = 'generativelanguage.googleapis.com';

function safeName(value) {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value)
    ? value
    : 'unavailable';
}

function safeCode(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(value)
    ? value
    : 'unavailable';
}

function numericStatus(error) {
  const status = error?.status ?? error?.statusCode;
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : 'unavailable';
}

function classifyError(error) {
  const status = numericStatus(error);
  const code = [error?.code, error?.cause?.code]
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  const names = [error?.name, error?.cause?.name]
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase();

  if (/tls|ssl|cert|secure/.test(`${code} ${names}`)) return 'TLS';
  if (/timeout|timed.?out|und_err_.*timeout|etimedout/.test(`${code} ${names}`)) return 'timeout';
  if (status === 401 || status === 403 || /auth|credential|unauthorized/.test(names)) return 'authentication';
  if (status === 404 || /model.?not.?found|not.?found.?model/.test(`${code} ${names}`)) return 'model-not-found';
  if (status === 429 || /quota|rate.?limit|resource.?exhausted/.test(`${code} ${names}`)) return 'quota/rate-limit';
  if (typeof status === 'number' && status >= 500) return 'provider-unavailable';
  if (status === 'unavailable' && /network|fetch|connection|socket|econn|enotfound|eai_again|typeerror/.test(`${code} ${names}`)) {
    return 'network';
  }
  return 'unknown';
}

function safeEndpoint(client) {
  if (client?.vertexai === true) return 'Vertex AI';

  try {
    const host = new URL(client?.apiClient?.getBaseUrl()).hostname.toLowerCase();
    return host === 'generativelanguage.googleapis.com'
      ? 'Gemini Developer API'
      : 'other endpoint';
  } catch {
    return 'unavailable';
  }
}

function safeFamily(error) {
  const family = error?.family;
  if (family === 4 || family === 'IPv4') return 'IPv4';
  if (family === 6 || family === 'IPv6') return 'IPv6';
  const addressFamily = typeof error?.address === 'string' ? isIP(error.address) : 0;
  return addressFamily === 4 ? 'IPv4' : addressFamily === 6 ? 'IPv6' : 'unavailable';
}

function nestedErrors(error) {
  if (!error) return [];
  if (Array.isArray(error.errors)) return error.errors.flatMap(nestedErrors);
  return [error];
}

function printNestedErrors(label, error) {
  const nested = nestedErrors(error);
  console.log(`${label} nested error count: ${nested.length}`);
  nested.forEach((item, index) => {
    const port = Number.isInteger(item?.port) && item.port >= 0 && item.port <= 65535
      ? item.port
      : 'unavailable';
    console.log(`${label} nested error ${index + 1}: name=${safeName(item?.name)}; code=${safeCode(item?.code)}; syscall=${safeCode(item?.syscall)}; family=${safeFamily(item)}; port=${port}`);
  });
}

const proxyVariables = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'];
const proxyConfigured = proxyVariables.some((name) => Boolean(process.env[name]?.trim()));

const { model } = getGeminiConfig();
let client;
let plainFetchStatus = 'unavailable';
let plainFetchError;
let sdkGeneratedTextReceived = false;
let sdkError;

try {
  const response = await fetch(`https://${API_HOST}/`);
  plainFetchStatus = response.status;
  await response.body?.cancel();
} catch (error) {
  plainFetchError = error;
}

try {
  client = await getGeminiClient();
  const response = await client.models.generateContent({
    model,
    contents: 'Reply with exactly: Gemini connection successful',
    config: { temperature: 0, maxOutputTokens: 32 }
  });
  sdkGeneratedTextReceived = typeof response?.text === 'string' && response.text.trim().length > 0;
} catch (error) {
  sdkError = error;
}

console.log(`Configured model: ${model}`);
console.log(`SDK endpoint: ${safeEndpoint(client)}`);
console.log(`Proxy environment configured: ${proxyConfigured}`);
console.log(`Ordinary Node fetch HTTP status: ${plainFetchStatus}`);
if (plainFetchError) printNestedErrors('Ordinary Node fetch', plainFetchError.cause || plainFetchError);
console.log(`SDK generated text received: ${sdkGeneratedTextReceived}`);

if (sdkError) {
  console.log(`SDK error classification: ${classifyError(sdkError)}`);
  console.log(`SDK error class/name: ${safeName(sdkError.name)}`);
  console.log(`SDK HTTP status: ${numericStatus(sdkError)}`);
  printNestedErrors('SDK', sdkError.cause || sdkError);
  process.exitCode = 1;
} else if (!sdkGeneratedTextReceived) {
  console.log('SDK error classification: unknown');
  console.log('SDK nested error count: 0');
  process.exitCode = 1;
} else {
  console.log('SDK error classification: none');
  console.log('SDK nested error count: 0');
}
