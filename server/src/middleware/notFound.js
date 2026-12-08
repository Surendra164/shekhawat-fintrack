import { apiResponse } from '../utils/apiResponse.js';

export function notFound(_req, res) {
  return res.status(404).json(apiResponse({ success: false, message: 'Route not found.' }));
}
