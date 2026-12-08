import { useCallback } from 'react';
import { getExpenses } from '../services/expenseService.js';
import { useApiResource } from './useApiResource.js';

export function useExpenses(params = {}, options = {}) {
  const loader = useCallback((query) => getExpenses(query), []);
  return useApiResource(loader, params, options.enabled !== false);
}
