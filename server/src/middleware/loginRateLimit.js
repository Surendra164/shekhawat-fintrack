import { rateLimit } from 'express-rate-limit';
import { apiResponse } from '../utils/apiResponse.js';

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json(apiResponse({
    success: false,
    message: 'Too many login attempts. Try again later.'
  }))
});

export const bootstrapRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json(apiResponse({
    success: false,
    message: 'Too many bootstrap attempts. Try again later.'
  }))
});
