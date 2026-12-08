import { z } from 'zod';
import { MAX_EXPENSE_AMOUNT } from '../constants/expense.js';

const companyName = z.string().trim().min(2).max(160);
const optionalEmail = z.string().trim().email().max(254).transform((value) => value.toLowerCase()).nullable();
const phoneNumber = z.string().trim().max(30).refine((value) => {
  const digits = value.replace(/\D/g, '');
  return /^[+\d\s().-]+$/.test(value) && digits.length >= 7 && digits.length <= 15;
}, 'Phone number must contain 7 to 15 digits and only common phone punctuation.').nullable();
const positiveExpenseAmount = z.number().finite().positive().max(MAX_EXPENSE_AMOUNT);

const companyDetailsPatch = z.object({
  companyName,
  contactEmail: optionalEmail,
  contactPhone: phoneNumber
}).strict().partial().refine((value) => Object.keys(value).length > 0, 'At least one company detail is required.');

const expenseSubmissionPatch = z.object({
  enabled: z.boolean(),
  maxAmount: positiveExpenseAmount
}).strict().partial().refine((value) => Object.keys(value).length > 0, 'At least one submission setting is required.');

const receiptRequirementsPatch = z.object({
  requiredForAll: z.boolean(),
  requiredAboveAmount: positiveExpenseAmount.nullable()
}).strict().partial().refine((value) => Object.keys(value).length > 0, 'At least one receipt requirement is required.');

const financialYearPatch = z.object({
  startMonth: z.number().int().min(1).max(12)
}).strict().partial().refine((value) => Object.keys(value).length > 0, 'A financial year setting is required.');

export const organizationSettingsPatchSchema = z.object({
  companyDetails: companyDetailsPatch.optional(),
  expenseSubmission: expenseSubmissionPatch.optional(),
  receiptRequirements: receiptRequirementsPatch.optional(),
  financialYear: financialYearPatch.optional()
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one setting must be provided.').superRefine((value, context) => {
  const maxAmount = value.expenseSubmission?.maxAmount;
  const receiptThreshold = value.receiptRequirements?.requiredAboveAmount;
  if (maxAmount !== undefined && receiptThreshold !== undefined && receiptThreshold !== null && receiptThreshold > maxAmount) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['receiptRequirements', 'requiredAboveAmount'],
      message: 'Receipt threshold cannot exceed the maximum permitted expense amount.'
    });
  }
});

const fullSettingsSchema = z.object({
  companyDetails: z.object({
    companyName: z.string().trim().max(160),
    contactEmail: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).nullable(),
    contactPhone: phoneNumber
  }).strict(),
  expenseSubmission: z.object({
    enabled: z.boolean(),
    maxAmount: positiveExpenseAmount
  }).strict(),
  receiptRequirements: z.object({
    requiredForAll: z.boolean(),
    requiredAboveAmount: positiveExpenseAmount.nullable()
  }).strict(),
  financialYear: z.object({ startMonth: z.number().int().min(1).max(12) }).strict()
}).strict().superRefine((settings, context) => {
  const threshold = settings.receiptRequirements.requiredAboveAmount;
  if (threshold !== null && threshold > settings.expenseSubmission.maxAmount) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['receiptRequirements', 'requiredAboveAmount'],
      message: 'Receipt threshold cannot exceed the maximum permitted expense amount.'
    });
  }
});

export const validateFullOrganizationSettings = (value) => fullSettingsSchema.parse(value);

