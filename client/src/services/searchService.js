import { apiClient, requestData } from './apiClient.js';

export const searchWorkspace = (params, { signal } = {}) => requestData(
  apiClient.get('/search', { params, signal })
);
