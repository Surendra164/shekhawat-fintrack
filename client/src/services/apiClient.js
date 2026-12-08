import axios from 'axios';
import { API_BASE_URL } from '../utils/apiConfig.js';
import { clearAccessToken, getAccessToken } from '../utils/authToken.js';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000
});

const STATUS_MESSAGES = {
  400: 'Please check the submitted information.',
  401: 'Your session has expired. Please sign in again.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested item could not be found.',
  409: 'This action conflicts with the current record state.',
  413: 'The requested export is too large. Narrow the filters and try again.',
  429: 'Too many requests. Please wait a moment and try again.',
  500: 'The server could not complete the request. Please try again later.'
};

export function normalizeApiError(error) {
  const status = error?.response?.status;
  const body = error?.response?.data;
  const message = typeof body?.message === 'string'
    ? body.message
    : status ? STATUS_MESSAGES[status] || 'The request could not be completed.'
      : 'Unable to connect. Check your network connection and try again.';
  const issues = Array.isArray(body?.data) ? body.data : [];
  const fieldErrors = issues.reduce((result, issue) => {
    if (issue?.field && typeof issue.message === 'string') result[issue.field] = issue.message;
    return result;
  }, {});

  return {
    status: status || null,
    message,
    fieldErrors,
    details: issues,
    code: status === 409 ? 'CONFLICT' : status === 413 ? 'EXPORT_TOO_LARGE' : status === 429 ? 'RATE_LIMITED' : null,
    isNetworkError: !error?.response
  };
}

export async function requestData(request) {
  const response = await request;
  if (response.data?.success !== true) {
    throw new Error(response.data?.message || 'The server returned an invalid response.');
  }
  return response.data.data;
}

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  const isLoginRequest = /\/auth\/login(?:\?|$)/.test(config.url || '');
  if (token && !isLoginRequest) config.headers.Authorization = `Bearer ${token}`;
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (typeof config.headers.delete === 'function') config.headers.delete('Content-Type');
    else delete config.headers['Content-Type'];
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginRequest = /\/auth\/login(?:\?|$)/.test(error.config?.url || '');
    if (error.response?.status === 401 && getAccessToken() && !isLoginRequest) {
      clearAccessToken();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('fintrack:session-expired'));
    }
    error.apiError = normalizeApiError(error);
    if (!error.response) error.message = error.apiError.message;
    return Promise.reject(error);
  }
);
