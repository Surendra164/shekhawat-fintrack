import { apiClient, requestData } from './apiClient.js';

export const getPendingExpenses = (params = {}) => requestData(apiClient.get('/expenses/review/pending', { params }));
export const getExpenseReviewDetails = (expenseId) => requestData(apiClient.get(`/expenses/review/${encodeURIComponent(expenseId)}`));
export const approveExpense = (expenseId) => requestData(apiClient.patch(`/expenses/review/${encodeURIComponent(expenseId)}/approve`, {}));
export const rejectExpense = (expenseId, managerComment) => requestData(apiClient.patch(`/expenses/review/${encodeURIComponent(expenseId)}/reject`, { managerComment }));
export const getExpenseReviewHistory = (expenseId) => requestData(apiClient.get(`/expenses/${encodeURIComponent(expenseId)}/review-history`));
export const getMyReviewStatus = (params = {}) => requestData(apiClient.get('/expenses/my/review-status', { params }));
