import { apiClient, requestData } from './apiClient.js';

export const getExpenseSummary = (params = {}) => requestData(apiClient.get('/expenses/analytics/summary', { params }));
export const getExpenseCategoryAnalytics = (params = {}) => requestData(apiClient.get('/expenses/analytics/categories', { params }));
export const getMonthlyExpenseAnalytics = (params = {}) => requestData(apiClient.get('/expenses/analytics/monthly', { params }));
export const getEmployeeExpenseAnalytics = (params = {}) => requestData(apiClient.get('/expenses/analytics/employees', { params }));
