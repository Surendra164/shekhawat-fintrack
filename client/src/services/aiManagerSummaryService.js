import { apiClient, requestData } from './apiClient.js';

export function createManagerSummary(period) {
  return requestData(apiClient.post('/ai/manager-summary', { period }));
}
