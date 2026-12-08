import multer from 'multer';
import { httpError } from '../utils/httpError.js';

const MAX_BILL_IMAGE_BYTES = 5 * 1024 * 1024;
export const BILL_IMAGE_UPLOAD_LIMITS = Object.freeze({
  fileSize: MAX_BILL_IMAGE_BYTES,
  files: 1,
  fields: 9,
  parts: 10,
  fieldSize: 8 * 1024
});
const allowedSignatures = [
  { mime: 'image/jpeg', matches: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  { mime: 'image/png', matches: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', matches: (buffer) => buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' }
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: BILL_IMAGE_UPLOAD_LIMITS
});

export function receiveBillImage(req, res, next) {
  upload.single('billImage')(req, res, (error) => {
    if (error) return next(error);

    if (req.is('multipart/form-data') && typeof req.body.amount === 'string') {
      const amount = req.body.amount.trim();
      if (/^(?:\d+)(?:\.\d+)?$/.test(amount)) req.body.amount = Number(amount);
    }
    return next();
  });
}

export function validateBillImage(req, _res, next) {
  const file = req.file;
  if (!file) return next();
  if (!file.buffer?.length) return next(httpError(400, 'Bill image cannot be empty.'));

  const detected = allowedSignatures.find(({ matches }) => matches(file.buffer));
  if (!detected) return next(httpError(400, 'Bill image must be a valid JPEG, PNG, or WebP file.'));
  req.billImageMimeType = detected.mime;
  return next();
}

export function rejectConflictingBillImageAction(req, _res, next) {
  if (req.file && (req.body.removeBillImage === true || req.body.removeBillImage === 'true')) {
    return next(httpError(400, 'Upload a replacement image or request image removal, not both.'));
  }
  return next();
}
