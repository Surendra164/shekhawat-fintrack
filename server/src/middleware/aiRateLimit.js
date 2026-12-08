import { rateLimit } from 'express-rate-limit';
import { apiResponse } from '../utils/apiResponse.js';

export const aiExpenseEstimateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: (_req, res) => res.status(429).json(apiResponse({
    success: false,
    message: 'Too many estimate requests. Please wait before trying again.'
  }))
});

export const aiExpenseInsightsRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: (_req, res) => res.status(429).json(apiResponse({
    success: false,
    message: 'Too many insight requests. Please wait before trying again.'
  }))
});

export const aiManagerSummaryRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: (_req, res) => res.status(429).json(apiResponse({
    success: false,
    message: 'Too many manager summary requests. Please wait before trying again.'
  }))
});
