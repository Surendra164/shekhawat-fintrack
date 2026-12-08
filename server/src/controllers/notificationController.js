import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../services/notificationService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listNotificationsController = asyncHandler(async (req, res) => {
  const data = await listNotifications(req.user.id, req.validated.query);
  return res.status(200).json(apiResponse({ success: true, message: 'Notifications retrieved.', data }));
});

export const getUnreadNotificationCountController = asyncHandler(async (req, res) => {
  const unreadCount = await getUnreadNotificationCount(req.user.id);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Unread notification count retrieved.',
    data: { unreadCount }
  }));
});

export const markNotificationReadController = asyncHandler(async (req, res) => {
  const notification = await markNotificationRead(req.user.id, req.validated.params.id);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Notification marked as read.',
    data: { notification }
  }));
});

export const markAllNotificationsReadController = asyncHandler(async (req, res) => {
  const data = await markAllNotificationsRead(req.user.id);
  return res.status(200).json(apiResponse({ success: true, message: 'Notifications marked as read.', data }));
});
