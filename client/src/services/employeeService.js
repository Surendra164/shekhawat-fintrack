import { apiClient, requestData } from './apiClient.js';

export const createEmployee = (employee) => requestData(apiClient.post('/users', employee));
export const getEmployees = (params = {}) => requestData(apiClient.get('/users', { params }));
export const getEmployeeById = (id) => requestData(apiClient.get(`/users/${encodeURIComponent(id)}`));
export const updateEmployee = (id, changes) => requestData(apiClient.patch(`/users/${encodeURIComponent(id)}`, changes));
export const updateEmployeeStatus = (id, status) => requestData(apiClient.patch(`/users/${encodeURIComponent(id)}/status`, { status }));
export const deleteEmployee = (id) => requestData(apiClient.delete(`/users/${encodeURIComponent(id)}`));
