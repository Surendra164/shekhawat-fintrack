import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { ACCOUNT_STATUSES, ROLES } from '../constants/roles.js';
import { NOTIFICATION_TYPES } from '../constants/notification.js';
import { httpError } from '../utils/httpError.js';

const SAFE_NOTIFICATION_FIELDS = 'recipient type title message relatedExpense readAt createdAt';

function idString(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value.toHexString === 'function') return value.toHexString();
  return value._id?.toString?.() || value.id?.toString?.() || null;
}

function toSafeNotification(notification) {
  return {
    id: notification._id.toString(),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    relatedExpenseId: idString(notification.relatedExpense),
    readAt: notification.readAt || null,
    createdAt: notification.createdAt
  };
}

async function createExpenseNotification({ recipientId, type, expenseId, title, message }) {
  if (!recipientId || !expenseId) throw new Error('Notification recipient or expense reference is unavailable.');
  const recipient = idString(recipientId);
  const relatedExpense = idString(expenseId);
  try {
    await Notification.updateOne(
      { recipient, type, relatedExpense },
      { $setOnInsert: { recipient, type, title, message, relatedExpense, readAt: null } },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
  } catch (error) {
    // The unique event index makes a racing retry equivalent to a successful upsert.
    if (error?.code === 11000) return;
    throw error;
  }
}

export async function notifyManagerExpenseSubmitted(expense) {
  const manager = await User.findOne({
    role: ROLES.MANAGER,
    status: ACCOUNT_STATUSES.ACTIVE,
    deletedAt: { $exists: false }
  }).select('_id').lean();
  if (!manager) throw new Error('No active Manager is available for expense notifications.');
  return createExpenseNotification({
    recipientId: manager._id,
    type: NOTIFICATION_TYPES.EXPENSE_SUBMITTED,
    expenseId: expense._id,
    title: 'Expense submitted',
    message: 'A new expense is ready for review.'
  });
}

export async function notifyExpenseApproved(expense) {
  return createExpenseNotification({
    recipientId: expense.user,
    type: NOTIFICATION_TYPES.EXPENSE_APPROVED,
    expenseId: expense._id,
    title: 'Expense approved',
    message: 'Your expense has been approved.'
  });
}

export async function notifyExpenseRejected(expense) {
  return createExpenseNotification({
    recipientId: expense.user,
    type: NOTIFICATION_TYPES.EXPENSE_REJECTED,
    expenseId: expense._id,
    title: 'Expense rejected',
    message: 'Your expense was not approved. Review the expense status for details.'
  });
}

export async function listNotifications(userId, query) {
  const filter = { recipient: userId };
  if (query.unreadOnly) filter.readAt = null;
  const skip = (query.page - 1) * query.limit;
  const [records, totalItems, unreadCount] = await Promise.all([
    Notification.find(filter).select(SAFE_NOTIFICATION_FIELDS)
      .sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: userId, readAt: null })
  ]);
  return {
    notifications: records.map(toSafeNotification),
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    },
    unreadCount
  };
}

export function getUnreadNotificationCount(userId) {
  return Notification.countDocuments({ recipient: userId, readAt: null });
}

export async function markNotificationRead(userId, notificationId) {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, recipient: userId, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true, runValidators: true }
  ).select(SAFE_NOTIFICATION_FIELDS).lean();
  if (notification) return toSafeNotification(notification);

  const existing = await Notification.findOne({ _id: notificationId, recipient: userId })
    .select(SAFE_NOTIFICATION_FIELDS).lean();
  if (!existing) throw httpError(404, 'Notification not found.');
  return toSafeNotification(existing);
}

export async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany(
    { recipient: userId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount || 0 };
}
