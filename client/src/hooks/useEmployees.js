import { useCallback } from 'react';
import { getEmployees } from '../services/employeeService.js';
import { useApiResource } from './useApiResource.js';

export function useEmployees(params = {}, options = {}) {
  const loader = useCallback((query) => getEmployees(query), []);
  return useApiResource(loader, params, options.enabled !== false);
}
