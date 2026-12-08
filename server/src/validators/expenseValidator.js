import { z } from 'zod';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AMOUNT,
  PAYMENT_METHODS
} from '../constants/expense.js';
import { isNotFutureUtcDateOnly, parseUtcDateOnly } from '../utils/dateOnly.js';

const titleSchema = z.string()
  .trim()
  .min(2, 'Title must contain at least 2 characters.')
  .max(160, 'Title must be 160 characters or fewer.');

const categorySchema = z.enum(Object.values(EXPENSE_CATEGORIES), {
  errorMap: () => ({ message: 'Category must be a supported expense category.' })
});

const amountSchema = z.number()
  .finite('Amount must be a finite number.')
  .positive('Amount must be greater than zero.')
  .max(MAX_EXPENSE_AMOUNT, `Amount cannot exceed ${MAX_EXPENSE_AMOUNT}.`);

const expenseDateSchema = z.string()
  .trim()
  .superRefine((value, context) => {
    if (parseUtcDateOnly(value) === null) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Expense date must be a valid date in YYYY-MM-DD format.' });
    } else if (!isNotFutureUtcDateOnly(value)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Expense date cannot be in the future.' });
    }
  })
  .transform(parseUtcDateOnly);

const descriptionSchema = z.string().trim().max(1000, 'Description must be 1000 characters or fewer.');
const vendorSchema = z.string().trim().max(160, 'Vendor must be 160 characters or fewer.');
const paymentMethodSchema = z.enum(Object.values(PAYMENT_METHODS), {
  errorMap: () => ({ message: 'Payment method must be supported.' })
});
const receiptNumberValueSchema = z.string().trim().max(120, 'Receipt number must be 120 characters or fewer.').nullable();

const submissionReceiptNumberSchema = z.preprocess((value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
}, receiptNumberValueSchema);

const updateReceiptNumberSchema = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
}, receiptNumberValueSchema).optional();

export const createExpenseSchema = z.object({
  title: titleSchema,
  category: categorySchema,
  amount: amountSchema,
  expenseDate: expenseDateSchema,
  description: descriptionSchema.optional(),
  vendor: vendorSchema.optional(),
  paymentMethod: paymentMethodSchema,
  receiptNumber: submissionReceiptNumberSchema
}).strict();

export const updateExpenseSchema = z.object({
  title: titleSchema.optional(),
  category: categorySchema.optional(),
  amount: amountSchema.optional(),
  expenseDate: expenseDateSchema.optional(),
  description: descriptionSchema.optional(),
  vendor: vendorSchema.optional(),
  paymentMethod: paymentMethodSchema.optional(),
  receiptNumber: updateReceiptNumberSchema,
  removeBillImage: z.preprocess((value) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  }, z.boolean()).optional()
}).strict().refine((updates) => Object.keys(updates).some((field) => field !== 'removeBillImage')
  || updates.removeBillImage === true, 'At least one editable field or bill image action is required.');

const queryDateSchema = z.string()
  .trim()
  .refine((value) => parseUtcDateOnly(value) !== null, 'Date must be a valid calendar date in YYYY-MM-DD format.')
  .transform(parseUtcDateOnly);

const positiveIntegerQuery = (defaultValue, maximum = Number.MAX_SAFE_INTEGER) => z.preprocess((value) => {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}, z.number().int().positive().max(maximum));

export const listExpensesQuerySchema = z.object({
  page: positiveIntegerQuery(1),
  limit: positiveIntegerQuery(10, 100),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional(),
  startDate: queryDateSchema.optional(),
  endDate: queryDateSchema.optional(),
  search: z.string().trim().max(100, 'Search must be 100 characters or fewer.')
    .transform((value) => value || undefined).optional(),
  employeeId: z.string().trim().min(1).max(50).optional(),
  sortBy: z.enum(['expenseDate', 'createdAt']).default('expenseDate'),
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

export const pendingReviewQuerySchema = z.object({
  page: positiveIntegerQuery(1),
  limit: positiveIntegerQuery(20, 100),
  category: z.enum(Object.values(EXPENSE_CATEGORIES)).optional(),
  startDate: queryDateSchema.optional(),
  endDate: queryDateSchema.optional(),
  employeeId: z.string().trim().min(1).max(50).optional()
}).strict().superRefine((query, context) => {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
});

export const myReviewStatusQuerySchema = z.object({
  status: z.enum(Object.values(EXPENSE_STATUSES)).optional(),
  startDate: queryDateSchema.optional(),
  endDate: queryDateSchema.optional(),
  page: positiveIntegerQuery(1),
  limit: positiveIntegerQuery(20, 100)
}).strict().superRefine((query, context) => {
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['startDate'],
      message: 'startDate must be on or before endDate.'
    });
  }
});

export const expenseIdParamsSchema = z.object({
  id: z.string().regex(/^[\da-fA-F]{24}$/, 'Expense ID must be a valid MongoDB ObjectId.')
}).strict();

export const reviewExpenseIdParamsSchema = z.object({
  expenseId: z.string().regex(/^[\da-fA-F]{24}$/, 'Expense ID must be a valid MongoDB ObjectId.')
}).strict();

export const approveExpenseBodySchema = z.preprocess(
  (body) => body ?? {},
  z.object({}).strict()
);

export const rejectExpenseBodySchema = z.object({
  managerComment: z.string()
    .trim()
    .min(1, 'Manager comment is required.')
    .max(1000, 'Manager comment must be 1000 characters or fewer.')
}).strict();
