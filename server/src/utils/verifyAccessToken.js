import jwt from 'jsonwebtoken';

/** Verify only application access tokens signed with HS256 and required identity claims. */
export function verifyAccessToken(token, secret) {
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }

  if (typeof payload !== 'object' || payload === null
    || typeof payload.sub !== 'string'
    || !Number.isInteger(payload.tokenVersion)) {
    return null;
  }
  return payload;
}
