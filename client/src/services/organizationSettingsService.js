import { apiClient, requestData } from './apiClient.js';

export const getOrganizationSettings = () =>
  requestData(apiClient.get('/organization-settings'));

export const updateOrganizationSettings = (changes) =>
  requestData(apiClient.patch('/organization-settings', changes));
