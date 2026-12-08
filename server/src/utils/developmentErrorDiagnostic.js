import { env } from '../config/env.js';

const SAFE_TYPE_ERROR_MESSAGES = [
  /^Cannot read properties of (?:undefined|null) \(reading '[A-Za-z_$][\w$]*'\)$/,
  /^Cannot set properties of (?:undefined|null) \(setting '[A-Za-z_$][\w$]*'\)$/,
  /^Cannot convert undefined or null to object$/,
  /^Assignment to constant variable\.?$/,
  /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)* is not a function$/,
  /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)* is not iterable$/
];

function safeErrorName(error) {
  return typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name)
    ? error.name : 'Error';
}

function safeErrorCode(error) {
  if (Number.isInteger(error?.code)) return error.code;
  if (typeof error?.code === 'string' && /^(?:ERR|MONGODB|BSON|ABORT|NETWORK|SERVER)_[A-Z0-9_]{1,50}$/i.test(error.code)) {
    return error.code;
  }
  return undefined;
}

function safeErrorMessage(error, name) {
  const message = typeof error?.message === 'string' ? error.message : '';
  if (name === 'TypeError' && SAFE_TYPE_ERROR_MESSAGES.some((pattern) => pattern.test(message))) {
    return message;
  }
  return message ? '[message redacted to avoid logging request or record data]' : '[message unavailable]';
}

function safeStackFrames(error) {
  if (typeof error?.stack !== 'string') return '[stack unavailable]';
  return error.stack.split('\n').slice(1)
    .filter((line) => /^\s*at\s/.test(line))
    .map((line) => line
      .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[redacted database URI]')
      .replace(/\bBearer\s+[^\s"'<>]+/gi, 'Bearer [redacted]')
      .replace(/\b(api[_ -]?key|password|secret|token)\b\s*[:=]\s*[^\s,;]+/gi, '$1: [redacted credential]')
      .replace(/\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[redacted email]')
      .replace(/\b[0-9a-f]{24}\b/gi, '[redacted object id]'))
    .join('\n') || '[stack frames unavailable]';
}

/** Development-only diagnostic that deliberately excludes request and record data. */
export function logDevelopmentErrorDiagnostic(context, error) {
  if (env.nodeEnv !== 'development') return;
  const name = safeErrorName(error);
  const message = safeErrorMessage(error, name);
  console.error(`${context} (development diagnostic).`, {
    name,
    code: safeErrorCode(error),
    message,
    stack: `${name}: ${message}\n${safeStackFrames(error)}`
  });
}
