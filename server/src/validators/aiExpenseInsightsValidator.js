import { z } from 'zod';

export const AI_INSIGHT_PERIODS = Object.freeze([
  'current-month',
  'previous-month',
  'last-3-months',
  'last-6-months',
  'financial-year'
]);

export const aiExpenseInsightsQuerySchema = z.object({
  period: z.enum(AI_INSIGHT_PERIODS).default('current-month')
}).strict();
