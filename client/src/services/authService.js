import { apiClient } from './apiClient.js';

export async function loginRequest({ email, password }) {
  const response = await apiClient.post('/auth/login', { email, password });
  const result = response.data?.data;
  if (response.data?.success !== true || typeof result?.token !== 'string' || !result.token) {
    throw new Error('The sign-in response was incomplete. Please try again.');
  }
  return result;
}

export async function getCurrentUser() {
  const response = await apiClient.get('/auth/me');
  const user = response.data?.data?.user;
  if (response.data?.success !== true || !user || typeof user.id !== 'string') {
    throw new Error('The current user response was incomplete. Please sign in again.');
  }
  return user;
}
