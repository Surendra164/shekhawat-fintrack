import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  getExpenseCategoriesAnalytics,
  getExpenseSummary,
  getMonthlyExpenseAnalytics
} from './expenseAnalyticsService.js';
import { generateText } from '../integrations/gemini/geminiService.js';
import { httpError } from '../utils/httpError.js';
import { AI_INSIGHT_PERIODS } from '../validators/aiExpenseInsightsValidator.js';
import { env } from '../config/env.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const PROMPT_VERSION = 'expense-insights-v1';
const DAY_MS = 86_400_000;
const insightCache = new Map();
const inFlightInsights = new Map();
const contentViolationPatterns = [
  ['digit', /\d/],
  ['currency-or-percentage-symbol', /[%\p{Sc}]/u],
  ['prohibited-term', /\b(fraud|fraudulent|misconduct|dishonesty|criminal)\b/i]
];

const aiInsightsSchema = {
  type: 'OBJECT',
  properties: {
    overallSummary: { type: 'STRING' },
    keyObservations: { type: 'ARRAY', items: { type: 'STRING' } },
    categoryInsights: { type: 'ARRAY', items: { type: 'STRING' } },
    monthlyTrendInsights: { type: 'ARRAY', items: { type: 'STRING' } },
    unusualPatternsForReview: { type: 'ARRAY', items: { type: 'STRING' } },
    costSavingSuggestions: { type: 'ARRAY', items: { type: 'STRING' } },
    recommendations: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: [
    'overallSummary', 'keyObservations', 'categoryInsights', 'monthlyTrendInsights',
    'unusualPatternsForReview', 'costSavingSuggestions', 'recommendations'
  ],
  propertyOrdering: [
    'overallSummary', 'keyObservations', 'categoryInsights', 'monthlyTrendInsights',
    'unusualPatternsForReview', 'costSavingSuggestions', 'recommendations'
  ]
};

const observation = z.string().trim().min(10).max(220);
const insightResponseValidator = z.object({
  overallSummary: z.string().trim().min(20).max(280),
  keyObservations: z.array(observation).min(1).max(6),
  categoryInsights: z.array(observation).max(5),
  monthlyTrendInsights: z.array(observation).max(5),
  unusualPatternsForReview: z.array(observation).max(4),
  costSavingSuggestions: z.array(observation).max(6),
  recommendations: z.array(observation).max(6)
}).strict();

const emptyAIInsights = Object.freeze({
  overallSummary: 'No expenses were recorded in the selected period or its comparison period.',
  keyObservations: [],
  categoryInsights: [],
  monthlyTrendInsights: [],
  unusualPatternsForReview: [],
  costSavingSuggestions: [],
  recommendations: []
});

const analytics = Object.freeze({
  getExpenseSummary,
  getExpenseCategoriesAnalytics,
  getMonthlyExpenseAnalytics
});

function utcDate(year, month, day = 1) {
  return new Date(Date.UTC(year, month, day));
}

function startOfMonth(date, monthOffset = 0) {
  return utcDate(date.getUTCFullYear(), date.getUTCMonth() + monthOffset, 1);
}

function endOfMonth(year, month) {
  return utcDate(year, month + 1, 0);
}

function previousYearSameDate(date) {
  const year = date.getUTCFullYear() - 1;
  const month = date.getUTCMonth();
  const day = Math.min(date.getUTCDate(), endOfMonth(year, month).getUTCDate());
  return utcDate(year, month, day);
}

function periodRanges(period, now, financialYearStartMonth = 4) {
  if (!AI_INSIGHT_PERIODS.includes(period)) throw httpError(400, 'Selected insight period is not supported.');
  const today = utcDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const thisMonth = startOfMonth(today);

  if (period === 'current-month') {
    const previousStart = startOfMonth(today, -1);
    const previousEnd = utcDate(
      previousStart.getUTCFullYear(),
      previousStart.getUTCMonth(),
      Math.min(today.getUTCDate(), endOfMonth(previousStart.getUTCFullYear(), previousStart.getUTCMonth()).getUTCDate())
    );
    return { current: { startDate: thisMonth, endDate: today }, previous: { startDate: previousStart, endDate: previousEnd } };
  }

  if (period === 'previous-month') {
    const currentStart = startOfMonth(today, -1);
    const previousStart = startOfMonth(today, -2);
    return {
      current: { startDate: currentStart, endDate: new Date(thisMonth.getTime() - DAY_MS) },
      previous: { startDate: previousStart, endDate: new Date(currentStart.getTime() - DAY_MS) }
    };
  }

  if (period === 'last-3-months' || period === 'last-6-months') {
    const months = period === 'last-3-months' ? 3 : 6;
    const currentStart = startOfMonth(today, 1 - months);
    const previousStart = startOfMonth(today, 1 - months * 2);
    return {
      current: { startDate: currentStart, endDate: today },
      previous: { startDate: previousStart, endDate: new Date(currentStart.getTime() - DAY_MS) }
    };
  }

  const startMonthIndex = financialYearStartMonth - 1;
  const financialYearStartYear = today.getUTCMonth() >= startMonthIndex
    ? today.getUTCFullYear()
    : today.getUTCFullYear() - 1;
  const financialYearStart = utcDate(financialYearStartYear, startMonthIndex, 1);
  return {
    current: { startDate: financialYearStart, endDate: today },
    previous: {
      startDate: utcDate(financialYearStart.getUTCFullYear() - 1, startMonthIndex, 1),
      endDate: previousYearSameDate(today)
    }
  };
}

function dateString(date) {
  return date.toISOString().slice(0, 10);
}

function rangeLabel(range) {
  return { startDate: dateString(range.startDate), endDate: dateString(range.endDate) };
}

function percentChange(current, previous) {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 10_000) / 100;
}

function trendDirection(current, previous) {
  if (current === previous) return 'unchanged';
  if (previous === 0 && current > 0) return 'new';
  return current > previous ? 'increased' : 'decreased';
}

function createChanges(current, previous) {
  const fields = [
    ['total', 'totalExpenseAmount', 'totalExpenseCount'],
    ['approved', 'approvedExpenseAmount', 'approvedExpenseCount'],
    ['pending', 'pendingExpenseAmount', 'pendingExpenseCount'],
    ['rejected', 'rejectedExpenseAmount', 'rejectedExpenseCount']
  ];
  return Object.fromEntries(fields.map(([name, amountField, countField]) => {
    const amount = current[amountField] - previous[amountField];
    const count = current[countField] - previous[countField];
    return [name, {
      amountChange: amount,
      amountPercentChange: percentChange(current[amountField], previous[amountField]),
      amountDirection: trendDirection(current[amountField], previous[amountField]),
      countChange: count,
      countPercentChange: percentChange(current[countField], previous[countField]),
      countDirection: trendDirection(current[countField], previous[countField])
    }];
  }));
}

function monthlyForRange(range, monthlyAnalytics, partialSummary) {
  const monthly = monthlyAnalytics.flatMap((result) => result.months)
    .filter((month) => {
      const firstOfMonth = utcDate(month.year, month.month - 1, 1);
      return firstOfMonth >= startOfMonth(range.startDate) && firstOfMonth <= range.endDate;
    })
    .map((month) => ({
      year: month.year,
      month: month.month,
      monthName: month.monthName,
      expenseCount: month.totalExpenseCount,
      totalAmount: month.totalExpenseAmount,
      approvedAmount: month.approvedAmount,
      pendingAmount: month.pendingAmount,
      rejectedAmount: month.rejectedAmount
    }));

  if (partialSummary) {
    const end = range.endDate;
    const lastMonth = monthly.find((month) => month.year === end.getUTCFullYear() && month.month === end.getUTCMonth() + 1);
    if (lastMonth) {
      lastMonth.expenseCount = partialSummary.totalExpenseCount;
      lastMonth.totalAmount = partialSummary.totalExpenseAmount;
      lastMonth.approvedAmount = partialSummary.approvedExpenseAmount;
      lastMonth.pendingAmount = partialSummary.pendingExpenseAmount;
      lastMonth.rejectedAmount = partialSummary.rejectedExpenseAmount;
    }
  }
  return monthly;
}

function buildFacts(period, ranges, currentSummary, previousSummary, categoryAnalytics, monthlyAnalytics, partialSummaries) {
  const categories = [...categoryAnalytics.categories]
    .sort((left, right) => right.totalAmount - left.totalAmount || left.category.localeCompare(right.category));
  const monthly = monthlyForRange(ranges.current, monthlyAnalytics, partialSummaries.current);
  const comparisonMonthly = monthlyForRange(ranges.previous, monthlyAnalytics, partialSummaries.previous);

  return {
    period,
    currentRange: rangeLabel(ranges.current),
    comparisonRange: rangeLabel(ranges.previous),
    current: currentSummary,
    comparison: previousSummary,
    changes: createChanges(currentSummary, previousSummary),
    categories,
    highestSpendingCategories: categories.filter((category) => category.totalAmount > 0).slice(0, 3),
    monthly,
    comparisonMonthly
  };
}

function hasExpenses(facts) {
  return facts.current.totalExpenseCount > 0 || facts.comparison.totalExpenseCount > 0;
}

function validateAIInsights(rawText) {
  let decoded;
  try {
    decoded = JSON.parse(rawText);
  } catch {
    throw httpError(502, 'AI insights returned an invalid response. Please try again.');
  }

  const result = insightResponseValidator.safeParse(decoded);
  if (!result.success) throw httpError(502, 'AI insights returned incomplete or invalid observations. Please try again.');

  const violations = Object.entries(result.data).flatMap(([field, value]) => {
    const entries = Array.isArray(value)
      ? value.map((text, index) => [`${field}[${index}]`, text])
      : [[field, value]];
    return entries.flatMap(([fieldPath, text]) => contentViolationPatterns
      .filter(([, pattern]) => pattern.test(text))
      .map(([category]) => ({ fieldPath, category })));
  });
  if (violations.length) {
    if (env.nodeEnv === 'development') {
      for (const { fieldPath, category } of violations) {
        console.warn('AI expense insights content validation rejected generated text (development diagnostic).', {
          fieldPath,
          category
        });
      }
    }
    throw httpError(502, 'AI insights contained unsupported claims. Please try again.');
  }
  return result.data;
}

function makePrompt(facts) {
  return [
    'Write advisory expense insights as JSON matching the response schema, based only on the aggregated backend facts below.',
    'Do not invent values, categories, months, or trends. The backend facts are authoritative. In every prose field, use no numeric characters and no currency or percentage notation.',
    'Describe category and monthly changes only when supported by the provided aggregates. If data is sparse, say so.',
    'Unusual patterns are matters for a human to review. Do not make allegations or judgments about people, and never identify an employee.',
    'Suggestions and recommendations must be practical and advisory. Do not approve, reject, change, or flag expense records.',
    `Aggregated facts: ${JSON.stringify(facts)}`
  ].join('\n');
}

function makeScope(user) {
  return {
    role: user.role,
    employeeId: user.role === 'USER' ? user.id : null
  };
}

function pruneCache(cacheStore, now) {
  for (const [key, entry] of cacheStore) {
    if (entry.expiresAt <= now) cacheStore.delete(key);
  }
  while (cacheStore.size >= MAX_CACHE_ENTRIES) {
    cacheStore.delete(cacheStore.keys().next().value);
  }
}

async function aggregateInsights(user, period, now, analyticsServices, financialYearStartMonth) {
  const ranges = periodRanges(period, now, financialYearStartMonth);
  const currentQuery = ranges.current;
  const comparisonQuery = ranges.previous;
  const years = [...new Set([
    ranges.current.startDate.getUTCFullYear(), ranges.current.endDate.getUTCFullYear(),
    ranges.previous.startDate.getUTCFullYear(), ranges.previous.endDate.getUTCFullYear()
  ])];
  const isPartialMonth = (range) => range.endDate.getUTCDate() < endOfMonth(
    range.endDate.getUTCFullYear(), range.endDate.getUTCMonth()
  ).getUTCDate();
  const partialRanges = ['current', 'previous'].filter((key) => isPartialMonth(ranges[key]));
  const results = await Promise.all([
    analyticsServices.getExpenseSummary(user, currentQuery),
    analyticsServices.getExpenseSummary(user, comparisonQuery),
    analyticsServices.getExpenseCategoriesAnalytics(user, currentQuery),
    ...years.map((year) => analyticsServices.getMonthlyExpenseAnalytics(user, { year })),
    ...partialRanges.map((key) => analyticsServices.getExpenseSummary(user, {
      startDate: startOfMonth(ranges[key].endDate),
      endDate: ranges[key].endDate
    }))
  ]);
  const [currentSummary, comparisonSummary, categoryData, ...monthlyAndPartial] = results;
  const monthlyData = monthlyAndPartial.slice(0, years.length);
  const partialSummaries = Object.fromEntries(partialRanges.map((key, index) => [key, monthlyAndPartial[years.length + index]]));
  return buildFacts(period, ranges, currentSummary, comparisonSummary, categoryData, monthlyData, partialSummaries);
}

/** Builds backend facts from existing analytics and adds cached, advisory AI prose. */
export async function getExpenseInsights(user, period, {
  analyticsServices = analytics,
  generate = generateText,
  now = new Date(),
  cacheStore = insightCache,
  inFlightStore = inFlightInsights,
  cacheNow = Date.now,
  financialYearStartMonth = 4
} = {}) {
  const facts = await aggregateInsights(user, period, now, analyticsServices, financialYearStartMonth);
  const scope = makeScope(user);
  const cacheKey = createHash('sha256')
    .update(JSON.stringify({ version: PROMPT_VERSION, scope, facts }))
    .digest('hex');
  const timestamp = cacheNow();
  const cached = cacheStore.get(cacheKey);
  if (cached && cached.expiresAt > timestamp) return cached.value;
  if (cached) cacheStore.delete(cacheKey);

  const activeRequest = inFlightStore.get(cacheKey);
  if (activeRequest) return activeRequest;

  const operation = (async () => {
    let aiInsights = emptyAIInsights;
    if (hasExpenses(facts)) {
      const raw = await generate(makePrompt(facts), {
        maxOutputTokens: 700,
        responseMimeType: 'application/json',
        responseJsonSchema: aiInsightsSchema
      });
      aiInsights = validateAIInsights(raw);
    }

    const value = {
      facts,
      aiInsights,
      disclaimer: 'AI insights are advisory summaries of historical aggregates, not live forecasts or evidence of fraud. Review source records before acting.'
    };
    pruneCache(cacheStore, cacheNow());
    cacheStore.set(cacheKey, { value, expiresAt: cacheNow() + CACHE_TTL_MS });
    return value;
  })().finally(() => {
    if (inFlightStore.get(cacheKey) === operation) inFlightStore.delete(cacheKey);
  });
  inFlightStore.set(cacheKey, operation);
  return operation;
}

// Exported for focused tests of the UTC date and April–March financial-year rules.
export function resolveInsightPeriod(period, now = new Date(), financialYearStartMonth = 4) {
  return periodRanges(period, now, financialYearStartMonth);
}
