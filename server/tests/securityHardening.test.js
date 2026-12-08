import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { BILL_IMAGE_UPLOAD_LIMITS, validateBillImage } from '../src/middleware/expenseUpload.js';
import { safeErrorLog } from '../src/utils/safeErrorLog.js';
import { listUsersQuerySchema } from '../src/validators/userValidator.js';
import { verifyAccessToken } from '../src/utils/verifyAccessToken.js';

test('multipart upload limits bound field count and buffered text size', () => {
  assert.deepEqual(BILL_IMAGE_UPLOAD_LIMITS, {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 9,
    parts: 10,
    fieldSize: 8 * 1024
  });
});

test('bill image validation accepts supported raster signatures and rejects arbitrary content', () => {
  const validPng = {
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    mimetype: 'text/plain',
    originalname: 'payload.txt'
  };
  const request = { file: validPng };
  let acceptedError;
  validateBillImage(request, {}, (error) => { acceptedError = error; });
  assert.equal(acceptedError, undefined);
  assert.equal(request.billImageMimeType, 'image/png');

  let rejectedError;
  validateBillImage({ file: { buffer: Buffer.from('not an image') } }, {}, (error) => { rejectedError = error; });
  assert.equal(rejectedError?.statusCode, 400);
});

test('safe error diagnostics omit arbitrary message and stack data', () => {
  const diagnostics = safeErrorLog(Object.assign(new Error('internal connection failure with hidden credentials'), {
    code: 'ECONNREFUSED'
  }));
  assert.deepEqual(diagnostics, { name: 'Error', code: 'ECONNREFUSED' });
  assert.equal(JSON.stringify(diagnostics).includes('secret'), false);
});

test('employee listing rejects pages beyond the bounded pagination range', () => {
  assert.equal(listUsersQuerySchema.safeParse({ page: '1000000' }).success, true);
  assert.equal(listUsersQuerySchema.safeParse({ page: '1000001' }).success, false);
});

test('access token verification rejects malformed, expired, wrongly signed, and non-HS256 tokens', () => {
  const secret = 'security-review-test-secret-with-at-least-32-bytes';
  const claims = { tokenVersion: 0 };
  const valid = jwt.sign(claims, secret, { algorithm: 'HS256', subject: '6650a4e55c7f136950000001', expiresIn: '1h' });
  const expired = jwt.sign(claims, secret, { algorithm: 'HS256', subject: '6650a4e55c7f136950000001', expiresIn: -1 });
  const wrongAlgorithm = jwt.sign(claims, secret, { algorithm: 'HS384', subject: '6650a4e55c7f136950000001', expiresIn: '1h' });
  const wrongSignature = jwt.sign(claims, 'different-security-review-test-secret', {
    algorithm: 'HS256', subject: '6650a4e55c7f136950000001', expiresIn: '1h'
  });

  assert.equal(verifyAccessToken(valid, secret)?.tokenVersion, 0);
  for (const token of ['not-a-jwt', expired, wrongAlgorithm, wrongSignature]) {
    assert.equal(verifyAccessToken(token, secret), null);
  }
});
