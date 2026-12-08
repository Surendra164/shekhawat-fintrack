import { useCallback } from 'react';
import { getExpenseReports } from '../services/reportService.js';
import { useApiResource } from './useApiResource.js';

export function useReports(params = {}, options = {}) {
  const loader = useCallback((query) => getExpenseReports(query), []);
  return useApiResource(loader, params, options.enabled !== false);
}
