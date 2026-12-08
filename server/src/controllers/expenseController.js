import {
  deletePendingExpense,
  approvePendingExpense,
  rejectPendingExpense,
  getExpenseReviewHistory,
  listMyExpenseReviewStatuses,
  getExpenseReviewDetails,
  getExpenseById,
  listExpenses,
  listPendingExpensesForReview,
  submitExpense,
  updatePendingExpense
} from '../services/expenseService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const submitExpenseController = asyncHandler(async (req, res) => {
  const result = await submitExpense(req.user.id, req.validated.body, req.file);
  return res.status(201).json(apiResponse({
    success: true,
    message: 'Expense submitted for review.',
    data: result
  }));
});

export const listExpensesController = asyncHandler(async (req, res) => {
  const data = await listExpenses(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expenses retrieved.',
    data
  }));
});

export const listPendingExpensesForReviewController = asyncHandler(async (req, res) => {
  const data = await listPendingExpensesForReview(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Pending expenses retrieved for review.',
    data
  }));
});

export const getExpenseReviewDetailsController = asyncHandler(async (req, res) => {
  const expense = await getExpenseReviewDetails(req.validated.params.expenseId);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense review details retrieved.',
    data: { expense }
  }));
});

export const approvePendingExpenseController = asyncHandler(async (req, res) => {
  const expense = await approvePendingExpense(req.validated.params.expenseId, req.user.id);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense approved.',
    data: { expense }
  }));
});

export const rejectPendingExpenseController = asyncHandler(async (req, res) => {
  const expense = await rejectPendingExpense(
    req.validated.params.expenseId,
    req.user.id,
    req.validated.body.managerComment
  );
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense rejected.',
    data: { expense }
  }));
});

export const getExpenseReviewHistoryController = asyncHandler(async (req, res) => {
  const history = await getExpenseReviewHistory(req.validated.params.expenseId, req.user);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense review history retrieved.',
    data: history
  }));
});

export const listMyExpenseReviewStatusesController = asyncHandler(async (req, res) => {
  const data = await listMyExpenseReviewStatuses(req.user.id, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense review statuses retrieved.',
    data
  }));
});

export const getExpenseController = asyncHandler(async (req, res) => {
  const expense = await getExpenseById(req.validated.params.id, req.user);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense retrieved.',
    data: { expense }
  }));
});

export const updateExpenseController = asyncHandler(async (req, res) => {
  const result = await updatePendingExpense(
    req.validated.params.id,
    req.user.id,
    req.validated.body,
    req.file
  );
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense updated.',
    data: result
  }));
});

export const deleteExpenseController = asyncHandler(async (req, res) => {
  const expenseId = await deletePendingExpense(req.validated.params.id, req.user.id);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Pending expense deleted.',
    data: { expenseId }
  }));
});
