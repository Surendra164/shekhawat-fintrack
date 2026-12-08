import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import mongoose from 'mongoose';
import Notification from '../src/models/Notification.js';
import User from '../src/models/User.js';
import { ACCOUNT_STATUSES, ROLES } from '../src/constants/roles.js';
import { NOTIFICATION_TYPES } from '../src/constants/notification.js';
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyExpenseApproved,
  notifyExpenseRejected,
  notifyManagerExpenseSubmitted
} from '../src/services/notificationService.js';
import {
  emptyNotificationBodySchema,
  listNotificationsQuerySchema,
  notificationIdParamsSchema
} from '../src/validators/notificationValidator.js';
import notificationRoutes from '../src/routes/notificationRoutes.js';
import { authenticateToken } from '../src/middleware/authenticateToken.js';

const originals = {
  find: Notification.find,
  findOne: Notification.findOne,
  findOneAndUpdate: Notification.findOneAndUpdate,
  updateOne: Notification.updateOne,
  updateMany: Notification.updateMany,
  countDocuments: Notification.countDocuments,
  userFindOne: User.findOne
};

afterEach(() => {
  Notification.find = originals.find;
  Notification.findOne = originals.findOne;
  Notification.findOneAndUpdate = originals.findOneAndUpdate;
  Notification.updateOne = originals.updateOne;
  Notification.updateMany = originals.updateMany;
  Notification.countDocuments = originals.countDocuments;
  User.findOne = originals.userFindOne;
});

function queryChain(value) {
  const chain = {
    select() { return chain; },
    sort() { return chain; },
    skip() { return chain; },
    limit() { return chain; },
    lean: async () => value
  };
  return chain;
}

test('Notification schema defines read defaults, safe event enum, and recipient/idempotency indexes', () => {
  const model = new Notification({
    recipient: new mongoose.Types.ObjectId(),
    type: NOTIFICATION_TYPES.EXPENSE_SUBMITTED,
    title: 'Expense submitted',
    message: 'A new expense is ready for review.',
    relatedExpense: new mongoose.Types.ObjectId()
  });
  assert.equal(model.readAt, null);
  const indexes = Notification.schema.indexes();
  assert.ok(indexes.some(([keys]) => keys.recipient === 1 && keys.readAt === 1 && keys.createdAt === -1));
  assert.ok(indexes.some(([keys, options]) => keys.recipient === 1 && keys.type === 1 && keys.relatedExpense === 1 && options.unique));
  assert.equal(model.validateSync(), undefined);
});

test('expense events use the active Manager for submissions and the owner for review outcomes', async () => {
  const managerId = new mongoose.Types.ObjectId();
  const employeeId = new mongoose.Types.ObjectId();
  const expenseId = new mongoose.Types.ObjectId();
  let managerFilter;
  User.findOne = (filter) => {
    managerFilter = filter;
    return { select() { return this; }, lean: async () => ({ _id: managerId }) };
  };
  const stored = new Map();
  const upsertCalls = [];
  Notification.updateOne = async (filter, update, options) => {
    upsertCalls.push({ filter, update, options });
    const key = `${filter.recipient}:${filter.type}:${filter.relatedExpense}`;
    if (!stored.has(key)) stored.set(key, update.$setOnInsert);
    return { upsertedCount: 1 };
  };

  const expense = { _id: expenseId, user: employeeId };
  await notifyManagerExpenseSubmitted(expense);
  await notifyManagerExpenseSubmitted(expense);
  await notifyExpenseApproved(expense);
  await notifyExpenseRejected(expense);

  assert.deepEqual(managerFilter, {
    role: ROLES.MANAGER,
    status: ACCOUNT_STATUSES.ACTIVE,
    deletedAt: { $exists: false }
  });
  assert.equal(stored.size, 3);
  assert.equal(upsertCalls[0].filter.recipient.toString(), managerId.toString());
  assert.equal(upsertCalls[0].filter.type, NOTIFICATION_TYPES.EXPENSE_SUBMITTED);
  assert.equal(upsertCalls[0].update.$setOnInsert.relatedExpense.toString(), expenseId.toString());
  assert.equal(upsertCalls[2].filter.recipient.toString(), employeeId.toString());
  assert.equal(upsertCalls[2].filter.type, NOTIFICATION_TYPES.EXPENSE_APPROVED);
  assert.equal(upsertCalls[3].filter.recipient.toString(), employeeId.toString());
  assert.equal(upsertCalls[3].filter.type, NOTIFICATION_TYPES.EXPENSE_REJECTED);
  assert.deepEqual(upsertCalls[0].options, { upsert: true, setDefaultsOnInsert: true, runValidators: true });
  assert.equal(JSON.stringify([...stored.values()]).includes('description'), false);
});

test('a duplicate-key race is treated as an already persisted event', async () => {
  const managerId = new mongoose.Types.ObjectId();
  User.findOne = () => ({ select() { return this; }, lean: async () => ({ _id: managerId }) });
  Notification.updateOne = async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); };
  await assert.doesNotReject(notifyManagerExpenseSubmitted({ _id: new mongoose.Types.ObjectId() }));
});

test('notification listing is recipient-scoped, paginated, and returns unread count', async () => {
  const userId = new mongoose.Types.ObjectId();
  const notificationId = new mongoose.Types.ObjectId();
  const expenseId = new mongoose.Types.ObjectId();
  let findFilter;
  let skipped;
  let limited;
  const record = {
    _id: notificationId, recipient: userId, type: NOTIFICATION_TYPES.EXPENSE_APPROVED,
    title: 'Expense approved', message: 'Your expense has been approved.', relatedExpense: expenseId,
    readAt: null, createdAt: new Date('2026-10-01T00:00:00Z'), password: 'must-not-return'
  };
  Notification.find = (filter) => {
    findFilter = filter;
    const chain = {
      select() { return chain; },
      sort() { return chain; },
      skip(value) { skipped = value; return chain; },
      limit(value) { limited = value; return chain; },
      lean: async () => [record]
    };
    return chain;
  };
  Notification.countDocuments = async (filter) => filter.readAt === null ? 4 : 10;
  const result = await listNotifications(userId.toString(), { page: 2, limit: 5, unreadOnly: true });
  assert.deepEqual(findFilter, { recipient: userId.toString(), readAt: null });
  assert.equal(skipped, 5);
  assert.equal(limited, 5);
  assert.equal(result.notifications[0].id, notificationId.toString());
  assert.equal(result.notifications[0].relatedExpenseId, expenseId.toString());
  assert.equal('password' in result.notifications[0], false);
  assert.deepEqual(result.pagination, { page: 2, limit: 5, totalItems: 4, totalPages: 1 });
  assert.equal(result.unreadCount, 4);
});

test('unread count and mark-all-read are restricted to the authenticated recipient', async () => {
  const userId = new mongoose.Types.ObjectId();
  const filters = [];
  Notification.countDocuments = async (filter) => { filters.push(filter); return 3; };
  assert.equal(await getUnreadNotificationCount(userId.toString()), 3);
  let updateFilter;
  Notification.updateMany = async (filter) => { updateFilter = filter; return { modifiedCount: 2 }; };
  assert.deepEqual(await markAllNotificationsRead(userId.toString()), { modifiedCount: 2 });
  assert.deepEqual(filters[0], { recipient: userId.toString(), readAt: null });
  assert.deepEqual(updateFilter, { recipient: userId.toString(), readAt: null });
});

test('mark-one-read is idempotent for the owner and hides another user notification as 404', async () => {
  const userId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const notificationId = new mongoose.Types.ObjectId();
  const updatedRecord = {
    _id: notificationId, type: NOTIFICATION_TYPES.EXPENSE_REJECTED,
    title: 'Expense rejected', message: 'Your expense was not approved.',
    relatedExpense: new mongoose.Types.ObjectId(), readAt: new Date(), createdAt: new Date()
  };
  let updateFilter;
  Notification.findOneAndUpdate = (filter) => { updateFilter = filter; return queryChain(updatedRecord); };
  const marked = await markNotificationRead(userId.toString(), notificationId.toString());
  assert.equal(marked.id, notificationId.toString());
  assert.equal(updateFilter.recipient, userId.toString());
  assert.equal(updateFilter.readAt, null);

  Notification.findOneAndUpdate = () => queryChain(null);
  let readFilter;
  Notification.findOne = (filter) => { readFilter = filter; return queryChain(null); };
  await assert.rejects(markNotificationRead(otherId.toString(), notificationId.toString()), { statusCode: 404 });
  assert.deepEqual(readFilter, { _id: notificationId.toString(), recipient: otherId.toString() });
});

test('notification query and ID validators enforce limits and valid ObjectIds', () => {
  assert.deepEqual(listNotificationsQuerySchema.parse({}), { page: 1, limit: 20, unreadOnly: false });
  assert.deepEqual(listNotificationsQuerySchema.parse({ page: '2', limit: '10', unreadOnly: 'true' }), { page: 2, limit: 10, unreadOnly: true });
  assert.equal(listNotificationsQuerySchema.safeParse({ unreadOnly: 'sometimes' }).success, false);
  assert.equal(listNotificationsQuerySchema.safeParse({ limit: '101' }).success, false);
  assert.equal(notificationIdParamsSchema.safeParse({ id: 'not-an-object-id' }).success, false);
  assert.deepEqual(emptyNotificationBodySchema.parse(undefined), {});
  assert.equal(emptyNotificationBodySchema.safeParse({ recipient: 'another-user' }).success, false);
});

test('notification APIs require authentication and expose only documented methods', () => {
  const authLayer = notificationRoutes.stack.find((layer) => !layer.route);
  assert.equal(authLayer?.handle, authenticateToken);
  const methods = notificationRoutes.stack.filter((layer) => layer.route).map((layer) => ({
    path: layer.route.path,
    methods: Object.keys(layer.route.methods)
  }));
  assert.deepEqual(methods, [
    { path: '/unread-count', methods: ['get'] },
    { path: '/read-all', methods: ['patch'] },
    { path: '/', methods: ['get'] },
    { path: '/:id/read', methods: ['patch'] }
  ]);
});
