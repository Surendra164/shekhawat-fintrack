import { z } from 'zod';

export const MANAGER_SUMMARY_PERIODS = Object.freeze([
  'current-month',
  'previous-month',
  'last-3-months',
  'last-6-months',
  'financial-year'
]);

export const aiManagerSummaryBodySchema = z.object({
  period: z.enum(MANAGER_SUMMARY_PERIODS).default('current-month')
}).strict();
