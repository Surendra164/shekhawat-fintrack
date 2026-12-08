import { apiClient, requestData } from './apiClient.js';

export function getExpenseInsights(period) {
  return requestData(apiClient.get('/ai/expense-insights', { params: { period } }));
}
