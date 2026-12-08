import { apiResponse } from '../utils/apiResponse.js';
import { safeErrorLog } from '../utils/safeErrorLog.js';

export function errorHandler(error, _req, res, _next) {
  if (error.name === 'MulterError') {
    const message = error.code === 'LIMIT_FILE_SIZE'
      ? 'Bill image must be 5 MB or smaller.'
      : error.code === 'LIMIT_UNEXPECTED_FILE'
        ? 'Only one billImage file is allowed.'
        : 'Multipart request is invalid.';
    return res.status(400).json(apiResponse({ success: false, message, data: null }));
  }
  const databaseConflict = error.code === 11000;
  const candidateStatus = databaseConflict ? 409
    : error.name === 'ValidationError' || error.name === 'CastError' ? 400
      : error.statusCode || error.status;
  const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599
    ? candidateStatus
    : 500;
  const message = statusCode === 500
    ? 'Internal server error.'
    : databaseConflict ? 'A record with a unique field already exists.'
      : error.message || 'Internal server error.';

  if (statusCode === 500) console.error('Unhandled API request error.', safeErrorLog(error));
  const data = statusCode === 500 ? null : error.details || (error.name === 'ValidationError'
    ? Object.values(error.errors).map(({ path, message: issue }) => ({ field: path, message: issue }))
    : null);
  return res.status(statusCode).json(apiResponse({ success: false, message, data }));
}
