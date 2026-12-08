import { httpError } from '../../utils/httpError.js';
import { getGeminiClient } from './geminiClient.js';
import { getGeminiConfig } from './geminiConfig.js';

function classifyProviderError(error) {
  const status = Number.isInteger(error?.status) ? error.status
    : Number.isInteger(error?.statusCode) ? error.statusCode : null;
  const nestedErrors = Array.isArray(error?.errors) ? error.errors : [];
  const names = [error?.name, error?.cause?.name, ...nestedErrors.map((item) => item?.name)]
    .filter((name) => typeof name === 'string').join(' ').toLowerCase();
  const codes = [error?.code, error?.cause?.code, ...nestedErrors.map((item) => item?.code)]
    .filter((code) => typeof code === 'string').join(' ').toUpperCase();

  if (status === 401 || status === 403 || /auth|credential/.test(names)) return 'authentication';
  if (status === 404 || /modelnotfound|modelunavailable/.test(names)) return 'model unavailable';
  if (status === 429 || /quota|rate.?limit/.test(names)) return 'quota/rate limit';
  if (status === 408 || status === 504 || /timeout|timed.?out|aborterror/.test(names)
    || /ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/.test(codes)) return 'timeout';
  if (/ERR_TLS|CERT_|CERTIFICATE|SELF_SIGNED|UNABLE_TO_VERIFY/.test(codes) || /tls|certificate/.test(names)) return 'secure connection';
  if ((status !== null && status >= 500) || /provider.?unavailable|server.?error/.test(names)) return 'provider unavailable';
  if (/network|fetch|connection|socket|typeerror|aggregateerror/.test(names)
    || /EACCES|ECONN|ENET|EHOST|EAI_AGAIN|ENOTFOUND|UND_ERR_CONNECT/.test(codes)) return 'network';
  return 'unknown';
}

function mapProviderError(error) {
  const classification = classifyProviderError(error);
  const status = Number.isInteger(error?.status) ? error.status
    : Number.isInteger(error?.statusCode) ? error.statusCode : null;
  const mapped = {
    authentication: httpError(502, 'Gemini authentication failed. Check the server API key and access settings.'),
    'model unavailable': httpError(503, 'The configured Gemini model is unavailable. Check GEMINI_MODEL.'),
    'quota/rate limit': httpError(429, 'Gemini is temporarily rate limited or its quota is exhausted. Try again later.'),
    timeout: httpError(503, 'Gemini did not respond in time. Try again later.'),
    'secure connection': httpError(503, 'A secure network connection to Gemini could not be established.'),
    'provider unavailable': httpError(503, 'Gemini is temporarily unavailable. Try again later.'),
    network: httpError(503, 'A network error prevented the Gemini request. Try again later.'),
    unknown: httpError(502, 'Gemini request failed.')
  }[classification];

  // Safe, non-sensitive diagnostics for local verification tools; never include provider text.
  mapped.geminiDiagnostics = { classification, status };
  return mapped;
}

/** Send a plain text prompt to Gemini and return normalized generated text. */
export async function generateText(prompt, {
  client,
  maxOutputTokens,
  responseMimeType,
  responseJsonSchema
} = {}) {
  const { model, maxOutputTokens: outputLimit, maxPromptCharacters } = getGeminiConfig();
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw httpError(400, 'A non-empty text prompt is required.');
  }
  if (prompt.length > maxPromptCharacters) {
    throw httpError(400, 'The text prompt exceeds the maximum allowed length.');
  }
  if (responseMimeType !== undefined && !['text/plain', 'application/json'].includes(responseMimeType)) {
    throw httpError(400, 'The requested Gemini response format is not supported.');
  }
  if (responseJsonSchema !== undefined && (!responseJsonSchema || typeof responseJsonSchema !== 'object' || Array.isArray(responseJsonSchema))) {
    throw httpError(400, 'The requested Gemini response schema is invalid.');
  }

  const tokenLimit = Number.isInteger(maxOutputTokens)
    ? Math.max(1, Math.min(maxOutputTokens, outputLimit))
    : outputLimit;
  let response;

  try {
    const geminiClient = client || await getGeminiClient();
    response = await geminiClient.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.2,
        maxOutputTokens: tokenLimit,
        httpOptions: { retryOptions: { attempts: 1 } },
        ...(responseMimeType ? { responseMimeType } : {}),
        ...(responseJsonSchema ? { responseJsonSchema } : {})
      }
    });
  } catch (error) {
    // Provider details and prompt content are deliberately excluded from logs and responses.
    if (error?.statusCode === 503 && error.message === 'Gemini is not configured. Set GEMINI_API_KEY on the server.') throw error;
    throw mapProviderError(error);
  }

  let text = '';
  let blocked = false;
  try {
    text = typeof response?.text === 'string' ? response.text.trim() : '';
    blocked = Boolean(response?.promptFeedback?.blockReason)
      || response?.candidates?.[0]?.finishReason === 'SAFETY';
  } catch {
    throw httpError(502, 'Gemini returned an unexpected response. Try again later.');
  }
  if (text) return text;
  throw httpError(502, blocked
    ? 'Gemini blocked the request. Rephrase the prompt and try again.'
    : 'Gemini returned an empty response. Try again later.');
}
