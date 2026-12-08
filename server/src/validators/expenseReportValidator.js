import { z } from 'zod';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES } from '../constants/expense.js';
import { parseUtcDateOnly } from '../utils/dateOnly.js';

export const calendarDate = z.string()
  .trim()
  .refine((value) => parseUtcDateOnly(value) !== null, 'Date must be a valid calendar date in YYYY-MM-DD format.')
  .transform(parseUtcDateOnly);

export const positiveIntegerQuery = (defaultValue, maximum) => z.preprocess((value) => {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}, z.number().int().positive().max(maximum));

const expenseReportFilterShape = {
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  employeeId: z.string().trim().min(1).max(50).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional()
};

function validateExpenseReportDateRange(query, context) {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
}

export const expenseReportQuerySchema = z.object({
  ...expenseReportFilterShape,
  page: positiveIntegerQuery(1, 1_000_000),
  limit: positiveIntegerQuery(20, 100)
}).strict().superRefine(validateExpenseReportDateRange);

export const expenseReportExportQuerySchema = z.object(expenseReportFilterShape)
  .strict()
  .superRefine(validateExpenseReportDateRange);

export const employeeReportQuerySchema = z.object({
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  department: z.string().trim().min(1).max(100).optional(),
  employeeId: z.string().trim().min(1).max(50).optional(),
  page: positiveIntegerQuery(1, 1_000_000),
  limit: positiveIntegerQuery(20, 100),
  sortBy: z.enum(['totalAmount', 'totalCount', 'employeeName']).default('totalAmount'),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
}).strict().superRefine((query, context) => {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
});

export const departmentReportQuerySchema = z.object({
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  department: z.string().trim().min(1).max(100).optional(),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional(),
  page: positiveIntegerQuery(1, 1_000_000),
  limit: positiveIntegerQuery(20, 100),
  sortBy: z.enum(['totalAmount', 'totalCount', 'department']).default('totalAmount'),
  sortOrder: z.enum(['asc', 'desc']).default('desc')
}).strict().superRefine((query, context) => {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
});

const reportPeriodQueryShape = {
  year: z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return Number.NaN;
    return Number(value);
  }, z.number().int().min(1900).max(9999)).optional(),
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  department: z.string().trim().min(1).max(100).optional(),
  employeeId: z.string().trim().min(1).max(50).optional(),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional()
};

function validateReportPeriodRange(query, context) {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
  if (query.year !== undefined && (query.startDate || query.endDate)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['year'],
      message: 'year cannot be combined with startDate or endDate.'
    });
  }
}

export const monthlyReportQuerySchema = z.object(reportPeriodQueryShape).strict().superRefine(validateReportPeriodRange);
export const yearlyReportQuerySchema = z.object(reportPeriodQueryShape).strict().superRefine(validateReportPeriodRange);

export const financialSummaryQuerySchema = z.object({
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  department: z.string().trim().min(1).max(100).optional(),
  employeeId: z.string().trim().min(1).max(50).optional(),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional()
}).strict().superRefine((query, context) => {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
});
