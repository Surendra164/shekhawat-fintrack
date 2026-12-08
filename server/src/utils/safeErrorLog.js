const SAFE_ERROR_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const SAFE_ERROR_CODE = /^[A-Z0-9_-]{1,40}$/;

/** Return stable diagnostics without logging an arbitrary error message or stack. */
export function safeErrorLog(error) {
  const name = typeof error?.name === 'string' && SAFE_ERROR_NAME.test(error.name)
    ? error.name
    : 'Error';
  const result = { name };
  if (Number.isInteger(error?.code)) result.code = error.code;
  else if (typeof error?.code === 'string' && SAFE_ERROR_CODE.test(error.code)) result.code = error.code;
  return result;
}
