import { useCallback } from 'react';
import { getPendingExpenses } from '../services/approvalService.js';
import { useApiResource } from './useApiResource.js';

export function useApprovals(params = {}, options = {}) {
  const loader = useCallback((query) => getPendingExpenses(query), []);
  return useApiResource(loader, params, options.enabled !== false);
}
