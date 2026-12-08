import { EXPENSE_STATUSES, PAYMENT_METHODS } from '../constants/expense.js';
import Expense from '../models/Expense.js';

const MAX_MATCHING_IDS = 5;
const VENDOR_SUFFIXES = new Set(['co', 'company', 'corp', 'corporation', 'inc', 'limited', 'llc', 'ltd', 'pvt']);

function vendorTokens(value) {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token && !VENDOR_SUFFIXES.has(token))
    .map((token) => token.length > 3 && token.endsWith('s') ? token.slice(0, -1) : token);
}

function vendorsAreSimilar(first, second) {
  const firstTokens = vendorTokens(first);
  const secondTokens = vendorTokens(second);
  if (!firstTokens.length || !secondTokens.length) return true;

  const firstSet = new Set(firstTokens);
  const secondSet = new Set(secondTokens);
  const intersection = [...firstSet].filter((token) => secondSet.has(token)).length;
  return intersection / new Set([...firstSet, ...secondSet]).size >= 0.5;
}

export async function findPotentialDuplicateWarning(userId, expenseData, excludeExpenseId) {
  const expenseDate = expenseData.expenseDate;
  if (!(expenseDate instanceof Date) || Number.isNaN(expenseDate.getTime())) return null;

  const dateStart = new Date(Date.UTC(
    expenseDate.getUTCFullYear(),
    expenseDate.getUTCMonth(),
    expenseDate.getUTCDate()
  ));
  const dateEnd = new Date(dateStart.getTime() + 24 * 60 * 60 * 1000);
  const filter = {
    user: userId,
    expenseDate: { $gte: dateStart, $lt: dateEnd },
    amount: expenseData.amount,
    category: expenseData.category,
    status: { $in: Object.values(EXPENSE_STATUSES) },
    title: { $type: 'string', $regex: /\S/ },
    paymentMethod: { $in: Object.values(PAYMENT_METHODS) }
  };
  if (excludeExpenseId) filter._id = { $ne: excludeExpenseId };

  let candidates;
  try {
    candidates = await Expense.find(filter)
      .select('_id vendor')
      .lean();
  } catch (error) {
    console.error('Expense duplicate check failed; continuing without a warning.', {
      errorName: error?.name || 'Error',
      errorCode: error?.code || null
    });
    return null;
  }

  const matches = candidates.filter((candidate) => vendorsAreSimilar(expenseData.vendor, candidate.vendor));
  if (!matches.length) return null;

  return {
    code: 'POTENTIAL_DUPLICATE',
    message: 'A similar expense already exists. You can still submit or update this expense.',
    matchingExpenseCount: matches.length,
    matchingExpenseIds: matches.slice(0, MAX_MATCHING_IDS).map(({ _id }) => _id.toString())
  };
}
