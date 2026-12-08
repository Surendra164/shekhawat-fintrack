import {
  getEmployeeExpenseAnalytics,
  getExpenseCategoriesAnalytics,
  getExpenseSummary,
  getMonthlyExpenseAnalytics
} from '../services/expenseAnalyticsService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getExpenseSummaryController = asyncHandler(async (req, res) => {
  const data = await getExpenseSummary(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense summary retrieved.',
    data
  }));
});

export const getExpenseCategoriesController = asyncHandler(async (req, res) => {
  const data = await getExpenseCategoriesAnalytics(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense category analytics retrieved.',
    data
  }));
});

export const getMonthlyExpenseAnalyticsController = asyncHandler(async (req, res) => {
  const data = await getMonthlyExpenseAnalytics(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Monthly expense analytics retrieved.',
    data
  }));
});

export const getEmployeeExpenseAnalyticsController = asyncHandler(async (req, res) => {
  const data = await getEmployeeExpenseAnalytics(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Employee expense analytics retrieved.',
    data
  }));
});
