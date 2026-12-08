import { apiClient, requestData } from './apiClient.js';

export const getNotifications = (params = {}) => requestData(apiClient.get('/notifications', { params }));
export const getUnreadNotificationCount = () => requestData(apiClient.get('/notifications/unread-count'));
export const markNotificationRead = (id) => requestData(apiClient.patch(`/notifications/${encodeURIComponent(id)}/read`, {}));
export const markAllNotificationsRead = () => requestData(apiClient.patch('/notifications/read-all', {}));
