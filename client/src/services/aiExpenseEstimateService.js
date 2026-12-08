import { apiClient, requestData } from './apiClient.js';

export function createExpenseEstimate(trip) {
  return requestData(apiClient.post('/ai/expense-estimate', trip));
}
