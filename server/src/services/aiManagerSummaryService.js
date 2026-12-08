import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  getDepartmentExpenseReport,
  getEmployeeExpenseReport,
  getFinancialSummaryReport,
  getMonthlyExpenseReport
} from './expenseReportService.js';
import { getExpenseCategoriesAnalytics } from './expenseAnalyticsService.js';
import { generateText } from '../integrations/gemini/geminiService.js';
import { httpError } from '../utils/httpError.js';
import { MANAGER_SUMMARY_PERIODS } from '../validators/aiManagerSummaryValidator.js';
import { resolveInsightPeriod } from './aiExpenseInsightsService.js';
import { ROLES } from '../constants/roles.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 150;
const PROMPT_VERSION = 'manager-summary-v1';
const cache = new Map();
const inFlight = new Map();

const responseSchema = {
  type: 'OBJECT',
  properties: {
    executiveSummary: { type: 'STRING' },
    overallExpenseObservations: { type: 'ARRAY', items: { type: 'STRING' } },
    departmentObservations: { type: 'ARRAY', items: { type: 'STRING' } },
    majorSpendingCategories: { type: 'ARRAY', items: { type: 'STRING' } },
    pendingApprovalObservations: { type: 'ARRAY', items: { type: 'STRING' } },
    unusualPatternsForHumanReview: { type: 'ARRAY', items: { type: 'STRING' } },
    costSavingOpportunities: { type: 'ARRAY', items: { type: 'STRING' } },
    managementRecommendations: { type: 'ARRAY', items: { type: 'STRING' } },
    importantLimitations: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: [
    'executiveSummary', 'overallExpenseObservations', 'departmentObservations', 'majorSpendingCategories',
    'pendingApprovalObservations', 'unusualPatternsForHumanReview', 'costSavingOpportunities',
    'managementRecommendations', 'importantLimitations'
  ],
  propertyOrdering: [
    'executiveSummary', 'overallExpenseObservations', 'departmentObservations', 'majorSpendingCategories',
    'pendingApprovalObservations', 'unusualPatternsForHumanReview', 'costSavingOpportunities',
    'managementRecommendations', 'importantLimitations'
  ]
};

const sentence = z.string().trim().min(10).max(240);
const managerSummarySchema = z.object({
  executiveSummary: z.string().trim().min(20).max(500),
  overallExpenseObservations: z.array(sentence).min(1).max(6),
  departmentObservations: z.array(sentence).max(8),
  majorSpendingCategories: z.array(z.string().trim().min(1).max(80)).max(6),
  pendingApprovalObservations: z.array(sentence).max(5),
  unusualPatternsForHumanReview: z.array(sentence).max(5),
  costSavingOpportunities: z.array(sentence).min(1).max(6),
  managementRecommendations: z.array(sentence).min(1).max(6),
  importantLimitations: z.array(sentence).min(1).max(6)
}).strict();

const noDataSummary = Object.freeze({
  executiveSummary: 'No expense activity was recorded in the selected period or comparison period.',
  overallExpenseObservations: [], departmentObservations: [], majorSpendingCategories: [],
  pendingApprovalObservations: [], unusualPatternsForHumanReview: [], costSavingOpportunities: [],
  managementRecommendations: [],
  importantLimitations: ['No expense records were available for this period; no AI-generated observations were produced.']
});

const defaultServices = Object.freeze({
  getFinancialSummaryReport,
  getMonthlyExpenseReport,
  getDepartmentExpenseReport,
  getEmployeeExpenseReport,
  getExpenseCategoriesAnalytics
});

function rangeQuery(range) {
  return { startDate: range.startDate, endDate: range.endDate };
}

function compactTotals(summary) {
  return {
    totalExpenseCount: summary.overall.totalExpenseCount,
    totalExpenseAmount: summary.overall.totalExpenseAmount,
    approved: summary.statusSummary.approved,
    pending: summary.statusSummary.pending,
    rejected: summary.statusSummary.rejected
  };
}

function diffByName(current, previous, key, amountField, countField) {
  const prior = new Map(previous.map((item) => [item[key], item]));
  const currentByName = new Map(current.map((item) => [item[key], item]));
  return [...new Set([...currentByName.keys(), ...prior.keys()])].map((name) => {
    const item = currentByName.get(name);
    const old = prior.get(name);
    return {
      [key]: name,
      amountChange: (item?.[amountField] ?? 0) - (old?.[amountField] ?? 0),
      countChange: (item?.[countField] ?? 0) - (old?.[countField] ?? 0),
      currentAvailable: Boolean(item),
      comparisonAvailable: Boolean(old)
    };
  });
}

function buildFacts(period, ranges, currentSummary, previousSummary, currentCategories, previousCategories,
  currentMonthly, previousMonthly, currentDepartments, previousDepartments, employees) {
  const categories = currentCategories.categories
    .filter((item) => item.expenseCount > 0)
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .slice(0, 8);
  const departments = currentDepartments.departments
    .map(({ department, employeeCount, totalExpenseCount, totalExpenseAmount, approvedExpenseCount,
      approvedExpenseAmount, pendingExpenseCount, pendingExpenseAmount, rejectedExpenseCount, rejectedExpenseAmount }) => ({
      department, employeeCount, totalExpenseCount, totalExpenseAmount,
      approvedExpenseCount, approvedExpenseAmount, pendingExpenseCount, pendingExpenseAmount,
      rejectedExpenseCount, rejectedExpenseAmount
    }));
  const previousDepartmentRows = previousDepartments.departments;
  const departmentChanges = diffByName(departments, previousDepartmentRows, 'department', 'totalExpenseAmount', 'totalExpenseCount');
  const categoryChanges = diffByName(categories, previousCategories.categories, 'category', 'totalAmount', 'expenseCount');
  const total = currentSummary.overall.totalExpenseCount;

  return {
    period,
    dateRanges: {
      current: { startDate: ranges.current.startDate.toISOString().slice(0, 10), endDate: ranges.current.endDate.toISOString().slice(0, 10) },
      comparison: { startDate: ranges.previous.startDate.toISOString().slice(0, 10), endDate: ranges.previous.endDate.toISOString().slice(0, 10) }
    },
    dataAvailability: {
      currentPeriodHasExpenses: total > 0,
      comparisonPeriodHasExpenses: previousSummary.overall.totalExpenseCount > 0,
      employeeAnalyticsAvailable: employees.employees.some((employee) => employee.totalExpenseCount > 0),
      departmentAnalyticsAvailable: currentDepartments.pagination.totalItems > 0
    },
    current: compactTotals(currentSummary),
    comparison: compactTotals(previousSummary),
    changes: {
      totalExpenseAmount: currentSummary.overall.totalExpenseAmount - previousSummary.overall.totalExpenseAmount,
      totalExpenseCount: total - previousSummary.overall.totalExpenseCount,
      approvedAmount: currentSummary.statusSummary.approved.amount - previousSummary.statusSummary.approved.amount,
      pendingAmount: currentSummary.statusSummary.pending.amount - previousSummary.statusSummary.pending.amount,
      rejectedAmount: currentSummary.statusSummary.rejected.amount - previousSummary.statusSummary.rejected.amount
    },
    categories,
    categoryChanges,
    monthly: currentMonthly.months.map(({ year, month, monthName, totalExpenseCount, totalExpenseAmount,
      approvedExpenseAmount, pendingExpenseAmount, rejectedExpenseAmount }) => ({
      year, month, monthName, totalExpenseCount, totalExpenseAmount,
      approvedExpenseAmount, pendingExpenseAmount, rejectedExpenseAmount
    })),
    comparisonMonthly: previousMonthly.months.map(({ year, month, monthName, totalExpenseCount, totalExpenseAmount,
      approvedExpenseAmount, pendingExpenseAmount, rejectedExpenseAmount }) => ({
      year, month, monthName, totalExpenseCount, totalExpenseAmount,
      approvedExpenseAmount, pendingExpenseAmount, rejectedExpenseAmount
    })),
    departments,
    departmentChanges,
    // Employee names and IDs are intentionally omitted from the response and Gemini prompt.
    anonymousEmployeeSpending: employees.employees.filter((employee) => employee.totalExpenseCount > 0).slice(0, 10).map((employee, index) => ({
      rank: index + 1,
      expenseCount: employee.totalExpenseCount,
      totalAmount: employee.totalExpenseAmount,
      approvedAmount: employee.approvedExpenseAmount,
      pendingAmount: employee.pendingExpenseAmount,
      rejectedAmount: employee.rejectedExpenseAmount
    }))
  };
}

async function getPeriodDatasets(user, range, services) {
  const query = rangeQuery(range);
  const reportPage = { ...query, page: 1, limit: 100, sortBy: 'totalAmount', sortOrder: 'desc' };
  const [summary, categories, monthly, firstDepartments, employees] = await Promise.all([
    services.getFinancialSummaryReport(query),
    services.getExpenseCategoriesAnalytics(user, query),
    services.getMonthlyExpenseReport(query),
    services.getDepartmentExpenseReport(reportPage),
    services.getEmployeeExpenseReport(reportPage)
  ]);
  const laterDepartmentPages = firstDepartments.pagination.totalPages > 1
    ? await Promise.all(Array.from({ length: firstDepartments.pagination.totalPages - 1 }, (_, index) =>
      services.getDepartmentExpenseReport({ ...reportPage, page: index + 2 })))
    : [];
  const departments = {
    departments: [firstDepartments, ...laterDepartmentPages].flatMap((result) => result.departments),
    pagination: firstDepartments.pagination
  };
  return { summary, categories, monthly, departments, employees };
}

function makePrompt(facts) {
  const { anonymousEmployeeSpending: _privateEmployeeBreakdown, ...minimumFacts } = facts;
  minimumFacts.departments = facts.departments.slice(0, 20);
  minimumFacts.departmentChanges = facts.departmentChanges.slice(0, 20);
  minimumFacts.departmentSummaryRemainder = {
    omittedDepartmentCount: Math.max(facts.departments.length - 20, 0),
    omittedExpenseCount: facts.departments.slice(20).reduce((total, row) => total + row.totalExpenseCount, 0),
    omittedExpenseAmount: facts.departments.slice(20).reduce((total, row) => total + row.totalExpenseAmount, 0)
  };
  return [
    'Create a concise management expense summary as JSON matching the response schema.',
    'Use only the supplied backend aggregates. Do not invent or repeat numeric amounts, counts, dates, percentages, or currency. Figures are separately provided as backend facts.',
    'Use only department and category names present in the input. Distinguish zero values from unavailable data using dataAvailability.',
    'Mention unusual patterns only as neutral items for human review. Never suggest fraud, misconduct, or blame. Do not approve, reject, or alter expense records.',
    'Recommendations are advisory, not verified facts. Include meaningful limitations about historical aggregates and missing currency/live pricing.',
    `Aggregated reporting data: ${JSON.stringify(minimumFacts)}`
  ].join('\n');
}

function validateSummary(rawText, facts) {
  let value;
  try { value = JSON.parse(rawText); } catch {
    throw httpError(502, 'The AI returned an invalid manager summary format. Please try again.');
  }
  const parsed = managerSummarySchema.safeParse(value);
  if (!parsed.success) throw httpError(502, 'The AI returned an incomplete manager summary. Please try again.');
  const output = parsed.data;
  const allText = Object.values(output).flatMap((entry) => Array.isArray(entry) ? entry : [entry]);
  if (allText.some((text) => /\d|%|[$\u20b9\u20ac\u00a3]|\b(fraud|fraudulent|misconduct|dishonesty|criminal|guilty|embezzl\w*|theft|steal\w*|corrupt\w*|suspicious)\b/i.test(text))) {
    throw httpError(502, 'The AI returned unsupported numerical or accusatory content. Please try again.');
  }
  const allowedCategories = new Set(facts.categories.map((item) => item.category));
  if (output.majorSpendingCategories.some((item) => !allowedCategories.has(item))) {
    throw httpError(502, 'The AI returned an unsupported spending category. Please try again.');
  }
  return output;
}

function trimCache(cacheStore, now) {
  for (const [key, value] of cacheStore) if (value.expiresAt <= now) cacheStore.delete(key);
  while (cacheStore.size >= MAX_CACHE_ENTRIES) cacheStore.delete(cacheStore.keys().next().value);
}

/** Generate a read-only manager summary using reporting services and shared Gemini integration. */
export async function generateManagerSummary(user, period, {
  services = defaultServices,
  generate = generateText,
  now = new Date(),
  cacheStore = cache,
  inFlightStore = inFlight,
  cacheNow = Date.now,
  financialYearStartMonth = 4
} = {}) {
  if (![ROLES.MANAGER, ROLES.ADMIN].includes(user?.role)) {
    throw httpError(403, 'You do not have permission to generate a manager summary.');
  }
  if (!MANAGER_SUMMARY_PERIODS.includes(period)) throw httpError(400, 'Selected reporting period is not supported.');
  const ranges = resolveInsightPeriod(period, now, financialYearStartMonth);
  const [current, comparison] = await Promise.all([
    getPeriodDatasets(user, ranges.current, services),
    getPeriodDatasets(user, ranges.previous, services)
  ]);
  const facts = buildFacts(period, ranges, current.summary, comparison.summary, current.categories,
    comparison.categories, current.monthly, comparison.monthly, current.departments, comparison.departments, current.employees);
  const cacheKey = createHash('sha256').update(JSON.stringify({ version: PROMPT_VERSION, role: user.role, facts })).digest('hex');
  const timestamp = cacheNow();
  const cached = cacheStore.get(cacheKey);
  if (cached && cached.expiresAt > timestamp) return cached.value;
  if (cached) cacheStore.delete(cacheKey);
  if (inFlightStore.has(cacheKey)) return inFlightStore.get(cacheKey);

  const operation = (async () => {
    let aiSummary = noDataSummary;
    if (facts.dataAvailability.currentPeriodHasExpenses || facts.dataAvailability.comparisonPeriodHasExpenses) {
      aiSummary = validateSummary(await generate(makePrompt(facts), {
        maxOutputTokens: 800,
        responseMimeType: 'application/json',
        responseJsonSchema: responseSchema
      }), facts);
    }
    const value = {
      facts,
      aiSummary,
      disclaimer: 'Management support only. These summaries describe historical aggregates, do not verify market prices or explain causes, and do not approve or reject expenses.'
    };
    trimCache(cacheStore, cacheNow());
    cacheStore.set(cacheKey, { value, expiresAt: cacheNow() + CACHE_TTL_MS });
    return value;
  })().finally(() => {
    if (inFlightStore.get(cacheKey) === operation) inFlightStore.delete(cacheKey);
  });
  inFlightStore.set(cacheKey, operation);
  return operation;
}
