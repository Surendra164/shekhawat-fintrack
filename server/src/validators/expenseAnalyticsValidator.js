import { z } from 'zod';
import { parseUtcDateOnly } from '../utils/dateOnly.js';

const calendarDate = z.string()
  .trim()
  .refine((value) => parseUtcDateOnly(value) !== null, 'Date must be a valid calendar date in YYYY-MM-DD format.')
  .transform(parseUtcDateOnly);

const positiveIntegerQuery = (defaultValue, maximum = 1_000_000) => z.preprocess((value) => {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}, z.number().int().positive().max(maximum));

function validateDateRange(query, context) {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
}

export const expenseAnalyticsDateRangeSchema = z.object({
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional()
}).strict().superRefine(validateDateRange);

export const monthlyExpenseAnalyticsQuerySchema = z.object({
  year: z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return Number.NaN;
    return Number(value);
  }, z.number().int().min(1900).max(9999)).optional()
}).strict();

export const employeeExpenseAnalyticsQuerySchema = z.object({
  employeeId: z.string().trim().min(1).max(50).optional(),
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  page: positiveIntegerQuery(1),
  limit: positiveIntegerQuery(20, 100)
}).strict().superRefine(validateDateRange);
