import OrganizationSettings from '../models/OrganizationSettings.js';
import { MAX_EXPENSE_AMOUNT } from '../constants/expense.js';
import { httpError } from '../utils/httpError.js';
import {
  organizationSettingsPatchSchema,
  validateFullOrganizationSettings
} from '../validators/organizationSettingsValidator.js';

export const ORGANIZATION_SETTINGS_ID = 'organization';
const MAX_UPDATE_ATTEMPTS = 5;

export const DEFAULT_ORGANIZATION_SETTINGS = Object.freeze({
  companyDetails: Object.freeze({ companyName: '', contactEmail: null, contactPhone: null }),
  expenseSubmission: Object.freeze({ enabled: true, maxAmount: MAX_EXPENSE_AMOUNT }),
  receiptRequirements: Object.freeze({ requiredForAll: false, requiredAboveAmount: null }),
  financialYear: Object.freeze({ startMonth: 4 })
});

function defaultValues() {
  return {
    companyDetails: { ...DEFAULT_ORGANIZATION_SETTINGS.companyDetails },
    expenseSubmission: { ...DEFAULT_ORGANIZATION_SETTINGS.expenseSubmission },
    receiptRequirements: { ...DEFAULT_ORGANIZATION_SETTINGS.receiptRequirements },
    financialYear: { ...DEFAULT_ORGANIZATION_SETTINGS.financialYear }
  };
}

function safeUpdatedBy(updatedBy) {
  if (!updatedBy) return null;
  const profile = typeof updatedBy === 'object' && typeof updatedBy.toHexString !== 'function' ? updatedBy : null;
  const rawId = profile?._id || (typeof updatedBy.toHexString === 'function' ? updatedBy : profile?.id) || updatedBy;
  return {
    id: typeof rawId.toHexString === 'function' ? rawId.toHexString() : String(rawId),
    fullName: profile?.fullName || null
  };
}

export function toSafeOrganizationSettings(settings = {}) {
  return {
    companyDetails: {
      companyName: settings.companyDetails?.companyName ?? DEFAULT_ORGANIZATION_SETTINGS.companyDetails.companyName,
      contactEmail: settings.companyDetails?.contactEmail ?? null,
      contactPhone: settings.companyDetails?.contactPhone ?? null
    },
    expenseSubmission: {
      enabled: settings.expenseSubmission?.enabled ?? DEFAULT_ORGANIZATION_SETTINGS.expenseSubmission.enabled,
      maxAmount: settings.expenseSubmission?.maxAmount ?? MAX_EXPENSE_AMOUNT
    },
    receiptRequirements: {
      requiredForAll: settings.receiptRequirements?.requiredForAll ?? false,
      requiredAboveAmount: settings.receiptRequirements?.requiredAboveAmount ?? null
    },
    financialYear: {
      startMonth: settings.financialYear?.startMonth ?? DEFAULT_ORGANIZATION_SETTINGS.financialYear.startMonth
    },
    revision: settings.revision ?? 1,
    updatedBy: safeUpdatedBy(settings.updatedBy),
    createdAt: settings.createdAt || null,
    updatedAt: settings.updatedAt || null
  };
}

function mergeSettings(current, patch) {
  const merged = {
    companyDetails: { ...current.companyDetails },
    expenseSubmission: { ...current.expenseSubmission },
    receiptRequirements: { ...current.receiptRequirements },
    financialYear: { ...current.financialYear }
  };
  for (const [group, values] of Object.entries(patch)) Object.assign(merged[group], values);
  return merged;
}

function patchFields(patch) {
  return Object.fromEntries(Object.entries(patch).flatMap(([group, values]) =>
    Object.entries(values).map(([field, value]) => [`${group}.${field}`, value])
  ));
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

export async function getOrganizationSettings() {
  const settings = await OrganizationSettings.findById(ORGANIZATION_SETTINGS_ID)
    .populate('updatedBy', 'fullName')
    .lean();
  return toSafeOrganizationSettings(settings || defaultValues());
}

export async function updateOrganizationSettings(input, actorId) {
  const patch = organizationSettingsPatchSchema.parse(input);

  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
    const current = await OrganizationSettings.findById(ORGANIZATION_SETTINGS_ID).lean();
    const currentValues = current ? toSafeOrganizationSettings(current) : { ...defaultValues(), revision: 1 };
    const merged = mergeSettings(currentValues, patch);
    try {
      validateFullOrganizationSettings(merged);
    } catch (error) {
      if (error.name !== 'ZodError') throw error;
      throw httpError(400, 'Organization settings are invalid.', error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message
      })));
    }

    if (!current) {
      try {
        const created = await OrganizationSettings.create({
          _id: ORGANIZATION_SETTINGS_ID,
          ...merged,
          revision: 1,
          updatedBy: actorId
        });
        return toSafeOrganizationSettings(created);
      } catch (error) {
        if (isDuplicateKey(error)) continue;
        throw error;
      }
    }

    const updated = await OrganizationSettings.findOneAndUpdate(
      { _id: ORGANIZATION_SETTINGS_ID, revision: current.revision ?? 1 },
      { $set: { ...patchFields(patch), revision: (current.revision ?? 1) + 1, updatedBy: actorId } },
      { new: true, runValidators: true }
    ).populate('updatedBy', 'fullName').lean();

    if (updated) return toSafeOrganizationSettings(updated);
  }

  throw httpError(409, 'Organization settings changed concurrently. Reload the settings and try again.');
}

export function assertExpenseSubmissionAllowed(expenseData, billImageFile, settings) {
  if (!settings.expenseSubmission.enabled) {
    throw httpError(403, 'Expense submissions are currently disabled by organization policy.');
  }
  if (expenseData.amount > settings.expenseSubmission.maxAmount) {
    throw httpError(400, `Expense amount cannot exceed the configured limit of ${settings.expenseSubmission.maxAmount}.`);
  }
  const receiptRequirements = settings.receiptRequirements;
  const receiptIsRequired = receiptRequirements.requiredForAll
    || (receiptRequirements.requiredAboveAmount !== null
      && expenseData.amount >= receiptRequirements.requiredAboveAmount);
  if (receiptIsRequired && !billImageFile) {
    throw httpError(400, 'A bill image is required for this expense under organization policy.');
  }
}
