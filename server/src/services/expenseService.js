import Expense from '../models/Expense.js';
import BillImageCleanup from '../models/BillImageCleanup.js';
import User from '../models/User.js';
import { EXPENSE_STATUSES } from '../constants/expense.js';
import { ROLES } from '../constants/roles.js';
import { httpError } from '../utils/httpError.js';
import { toSafeExpense } from '../utils/safeExpense.js';
import { deleteBillImage, uploadBillImage } from '../integrations/cloudinary/cloudinaryClient.js';
import { findPotentialDuplicateWarning } from './expenseDuplicateService.js';
import { assertExpenseSubmissionAllowed, getOrganizationSettings } from './organizationSettingsService.js';
import { notifyExpenseApproved, notifyExpenseRejected, notifyManagerExpenseSubmitted } from './notificationService.js';
import { safeErrorLog } from '../utils/safeErrorLog.js';
import { escapeRegex } from '../utils/searchText.js';

const SAFE_EXPENSE_FIELDS = [
  'user', 'title', 'category', 'amount', 'expenseDate', 'description', 'vendor',
  'paymentMethod', 'receiptNumber', 'billImage', 'status', 'managerComment',
  'reviewedBy', 'reviewedAt', 'createdAt', 'updatedAt'
].join(' ');
const EDITABLE_EXPENSE_FIELDS = [
  'title', 'category', 'amount', 'expenseDate', 'description',
  'vendor', 'paymentMethod', 'receiptNumber'
];

async function attemptExpenseNotification(notify, eventType, expense) {
  try {
    await notify(expense);
  } catch (error) {
    console.error('Expense notification could not be persisted after the expense operation.', {
      eventType,
      ...safeErrorLog(error)
    });
  }
}

function assertExpenseAccessRole(user) {
  if (![ROLES.USER, ROLES.MANAGER, ROLES.ADMIN].includes(user.role)) {
    throw httpError(403, 'You do not have permission to access expenses.');
  }
}

function createDateFilter(startDate, endDate) {
  const filter = {};
  if (startDate) filter.$gte = startDate;
  if (endDate) filter.$lt = new Date(endDate.getTime() + 24 * 60 * 60 * 1000);
  return Object.keys(filter).length ? filter : undefined;
}

async function resolveEmployeeId(employeeId) {
  if (!employeeId) return undefined;
  const employee = await User.findOne({ employeeId }).select('_id').lean();
  return employee?._id;
}

function createExpenseFilter(user, query) {
  const filter = {};

  if (user.role === ROLES.USER) {
    filter.user = user.id;
  } else if (query.employeeObjectId) {
    filter.user = query.employeeObjectId;
  }

  if (query.category) filter.category = query.category;
  if (query.status) filter.status = query.status;

  const dateFilter = createDateFilter(query.startDate, query.endDate);
  if (dateFilter) filter.expenseDate = dateFilter;

  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: search }, { vendor: search }];
  }

  return filter;
}

async function stageImageCleanup(publicId, reason, expenseId) {
  if (!publicId) return null;
  return BillImageCleanup.create({ publicId, reason, expenseId, status: 'STAGED' });
}

async function removeStagedCleanup(cleanup) {
  if (!cleanup) return;
  await BillImageCleanup.deleteOne({ _id: cleanup._id, status: 'STAGED' });
}

async function cleanupImage(publicId, reason, expenseId, cleanup = null) {
  if (!publicId) return true;
  let record = cleanup;
  try {
    if (!record) record = await BillImageCleanup.create({
      publicId, reason, expenseId, status: 'PENDING'
    });
    else {
      record.status = 'PENDING';
      await record.save();
    }
  } catch {
    console.error('Bill image cleanup could not be queued.', { publicId, reason });
    return false;
  }

  try {
    const removed = await deleteBillImage(publicId);
    if (removed) await BillImageCleanup.deleteOne({ _id: record._id });
    else await BillImageCleanup.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    return removed;
  } catch {
    await BillImageCleanup.updateOne({ _id: record._id }, { $inc: { attempts: 1 } }).catch(() => {});
    console.error('Bill image cleanup remains pending.', { publicId, reason });
    return false;
  }
}

export async function submitExpense(employeeId, expenseData, billImageFile, {
  settingsReader = getOrganizationSettings,
  duplicateFinder = findPotentialDuplicateWarning,
  imageUploader = uploadBillImage,
  notify = notifyManagerExpenseSubmitted
} = {}) {
  const settings = await settingsReader();
  assertExpenseSubmissionAllowed(expenseData, billImageFile, settings);
  const duplicateWarning = await duplicateFinder(employeeId, expenseData);
  const billImage = billImageFile ? await imageUploader(billImageFile) : undefined;
  try {
    const expense = await Expense.create({
      user: employeeId,
      title: expenseData.title,
      category: expenseData.category,
      amount: expenseData.amount,
      expenseDate: expenseData.expenseDate,
      description: expenseData.description,
      vendor: expenseData.vendor,
      paymentMethod: expenseData.paymentMethod,
      receiptNumber: expenseData.receiptNumber,
      billImage,
      status: EXPENSE_STATUSES.PENDING,
      reviewedBy: null,
      reviewedAt: null,
      managerComment: null
    });

    await attemptExpenseNotification(notify, 'EXPENSE_SUBMITTED', expense);
    return { expense: toSafeExpense(expense), duplicateWarning };
  } catch (error) {
    if (billImage?.publicId) {
      await cleanupImage(billImage.publicId, 'UPLOAD_ROLLBACK');
    }
    throw error;
  }
}

export async function listExpenses(user, query) {
  assertExpenseAccessRole(user);
  const employeeObjectId = user.role === ROLES.USER
    ? undefined
    : await resolveEmployeeId(query.employeeId);

  if (user.role !== ROLES.USER && query.employeeId && !employeeObjectId) {
    return {
      expenses: [],
      pagination: { page: query.page, limit: query.limit, totalItems: 0, totalPages: 0 }
    };
  }

  const filter = createExpenseFilter(user, { ...query, employeeObjectId });
  const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [query.sortBy]: sortDirection, _id: sortDirection };
  const skip = (query.page - 1) * query.limit;

  const [expenses, totalItems] = await Promise.all([
    Expense.find(filter).select(SAFE_EXPENSE_FIELDS).sort(sort).skip(skip).limit(query.limit).lean(),
    Expense.countDocuments(filter)
  ]);

  return {
    expenses: expenses.map(toSafeExpense),
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}

export async function listMyExpenseReviewStatuses(userId, query) {
  const filter = { user: userId };
  if (query.status) filter.status = query.status;
  const dateFilter = createDateFilter(query.startDate, query.endDate);
  if (dateFilter) filter.expenseDate = dateFilter;

  const skip = (query.page - 1) * query.limit;
  const [expenses, totalItems] = await Promise.all([
    Expense.find(filter)
      .select('title category amount expenseDate vendor paymentMethod receiptNumber billImage status managerComment reviewedAt createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Expense.countDocuments(filter)
  ]);

  return {
    expenses: expenses.map((expense) => ({
      id: expense._id.toString(),
      title: expense.title,
      category: expense.category,
      amount: expense.amount,
      expenseDate: expense.expenseDate,
      vendor: expense.vendor,
      paymentMethod: expense.paymentMethod,
      receiptNumber: expense.receiptNumber,
      billImage: expense.billImage
        ? { secureUrl: expense.billImage.secureUrl, metadata: expense.billImage.metadata || null }
        : null,
      submittedAt: expense.createdAt,
      status: expense.status,
      managerComment: expense.status === EXPENSE_STATUSES.REJECTED ? expense.managerComment || null : null,
      reviewedAt: expense.status === EXPENSE_STATUSES.PENDING ? null : expense.reviewedAt || null
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}

export async function listPendingExpensesForReview(query) {
  const match = { status: EXPENSE_STATUSES.PENDING };
  if (query.category) match.category = query.category;
  if (query.startDate || query.endDate) {
    match.expenseDate = {};
    if (query.startDate) match.expenseDate.$gte = query.startDate;
    if (query.endDate) match.expenseDate.$lt = new Date(query.endDate.getTime() + 24 * 60 * 60 * 1000);
  }
  const skip = (query.page - 1) * query.limit;
  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: User.collection.name,
        let: { employeeUserId: '$user' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$employeeUserId'] } } },
          ...(query.employeeId ? [{ $match: { employeeId: query.employeeId } }] : []),
          { $project: { _id: 0, fullName: 1, employeeId: 1, department: 1, designation: 1 } }
        ],
        as: 'employee'
      }
    },
    { $unwind: '$employee' },
    {
      $facet: {
        expenses: [
          { $sort: { createdAt: 1, _id: 1 } },
          { $skip: skip },
          { $limit: query.limit },
          {
            $project: {
              _id: 0,
              expenseId: { $toString: '$_id' },
              title: 1,
              category: 1,
              amount: 1,
              expenseDate: 1,
              description: 1,
              vendor: 1,
              paymentMethod: 1,
              receiptNumber: 1,
              billImage: {
                $cond: [
                  { $ifNull: ['$billImage.secureUrl', false] },
                  { secureUrl: '$billImage.secureUrl', metadata: { $ifNull: ['$billImage.metadata', null] } },
                  null
                ]
              },
              submittedAt: '$createdAt',
              status: 1,
              employee: 1
            }
          }
        ],
        metadata: [{ $count: 'totalItems' }]
      }
    }
  ];
  const [result = { expenses: [], metadata: [] }] = await Expense.aggregate(pipeline);
  const totalItems = result.metadata[0]?.totalItems || 0;
  return {
    expenses: result.expenses,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}

export async function getExpenseReviewDetails(expenseId) {
  const expense = await Expense.findById(expenseId)
    .select('title category amount expenseDate description vendor paymentMethod receiptNumber billImage status managerComment reviewedBy reviewedAt createdAt user')
    .populate({
      path: 'user',
      select: 'fullName employeeId department designation',
      match: { deletedAt: { $exists: false } }
    })
    .lean();

  if (!expense || !expense.user) throw httpError(404, 'Expense not found.');

  return {
    expenseId: expense._id.toString(),
    title: expense.title,
    category: expense.category,
    amount: expense.amount,
    expenseDate: expense.expenseDate,
    description: expense.description,
    vendor: expense.vendor,
    paymentMethod: expense.paymentMethod,
    receiptNumber: expense.receiptNumber,
    billImage: expense.billImage
      ? { secureUrl: expense.billImage.secureUrl, metadata: expense.billImage.metadata || null }
      : null,
    status: expense.status,
    submittedAt: expense.createdAt,
    managerComment: expense.managerComment || null,
    reviewedBy: expense.reviewedBy?.toString() || null,
    reviewedAt: expense.reviewedAt || null,
    employee: {
      fullName: expense.user.fullName,
      employeeId: expense.user.employeeId,
      department: expense.user.department,
      designation: expense.user.designation
    }
  };
}

export async function getExpenseReviewHistory(expenseId, user) {
  if (![ROLES.USER, ROLES.MANAGER, ROLES.ADMIN].includes(user.role)) {
    throw httpError(403, 'You do not have permission to access expense review history.');
  }

  const filter = { _id: expenseId };
  if (user.role === ROLES.USER) filter.user = user.id;

  const expense = await Expense.findOne(filter)
    .select('_id user title status createdAt reviewedBy reviewedAt managerComment')
    .populate([
      {
        path: 'user',
        select: 'fullName employeeId department designation',
        match: { deletedAt: { $exists: false } }
      },
      {
        path: 'reviewedBy',
        select: 'fullName employeeId department designation',
        match: { deletedAt: { $exists: false } }
      }
    ])
    .lean();

  if (!expense || !expense.user) throw httpError(404, 'Expense not found.');

  const reviewHistory = ['APPROVED', 'REJECTED'].includes(expense.status)
    ? [{
      action: expense.status,
      reviewedBy: expense.reviewedBy ? {
        fullName: expense.reviewedBy.fullName,
        employeeId: expense.reviewedBy.employeeId,
        department: expense.reviewedBy.department,
        designation: expense.reviewedBy.designation
      } : null,
      reviewedAt: expense.reviewedAt || null,
      ...(expense.status === 'REJECTED' ? { managerComment: expense.managerComment || null } : {})
    }]
    : [];

  return {
    expenseId: expense._id.toString(),
    title: expense.title,
    status: expense.status,
    submittedAt: expense.createdAt,
    employee: {
      fullName: expense.user.fullName,
      employeeId: expense.user.employeeId,
      department: expense.user.department,
      designation: expense.user.designation
    },
    reviewHistory
  };
}

export async function approvePendingExpense(expenseId, managerId, { notify = notifyExpenseApproved } = {}) {
  const expense = await Expense.findOneAndUpdate(
    { _id: expenseId, status: EXPENSE_STATUSES.PENDING },
    {
      $set: {
        status: EXPENSE_STATUSES.APPROVED,
        reviewedBy: managerId,
        reviewedAt: new Date(),
        managerComment: null
      }
    },
    { new: true, runValidators: true }
  ).select(SAFE_EXPENSE_FIELDS).lean();

  if (!expense) {
    if (!await Expense.exists({ _id: expenseId })) throw httpError(404, 'Expense not found.');
    throw httpError(409, 'Only pending expenses can be approved.');
  }

  await attemptExpenseNotification(notify, 'EXPENSE_APPROVED', expense);
  return toSafeExpense(expense);
}

export async function rejectPendingExpense(expenseId, managerId, managerComment, { notify = notifyExpenseRejected } = {}) {
  const trimmedComment = managerComment.trim();
  const expense = await Expense.findOneAndUpdate(
    { _id: expenseId, status: EXPENSE_STATUSES.PENDING },
    {
      $set: {
        status: EXPENSE_STATUSES.REJECTED,
        managerComment: trimmedComment,
        reviewedBy: managerId,
        reviewedAt: new Date()
      }
    },
    { new: true, runValidators: true }
  ).select(SAFE_EXPENSE_FIELDS).lean();

  if (!expense) {
    if (!await Expense.exists({ _id: expenseId })) throw httpError(404, 'Expense not found.');
    throw httpError(409, 'Only pending expenses can be rejected.');
  }

  await attemptExpenseNotification(notify, 'EXPENSE_REJECTED', expense);
  return toSafeExpense(expense);
}

export async function getExpenseById(expenseId, user) {
  assertExpenseAccessRole(user);
  const filter = { _id: expenseId };
  if (user.role === ROLES.USER) filter.user = user.id;

  const expense = await Expense.findOne(filter).select(SAFE_EXPENSE_FIELDS).lean();
  if (!expense) throw httpError(404, 'Expense not found.');
  return toSafeExpense(expense);
}

async function findOwnedExpense(expenseId, userId) {
  return Expense.exists({ _id: expenseId, user: userId });
}

async function throwExpenseMutationError(expenseId, userId) {
  if (!await findOwnedExpense(expenseId, userId)) {
    throw httpError(404, 'Expense not found.');
  }
  throw httpError(409, 'Only pending expenses can be changed.');
}

export async function updatePendingExpense(expenseId, userId, validatedUpdates, billImageFile) {
  const updates = Object.fromEntries(
    EDITABLE_EXPENSE_FIELDS
      .filter((field) => Object.hasOwn(validatedUpdates, field))
      .map((field) => [field, validatedUpdates[field]])
  );

  const removeImage = validatedUpdates.removeBillImage === true;
  const changesImage = Boolean(billImageFile) || removeImage;
  const current = await Expense.findOne({ _id: expenseId, user: userId })
    .select('_id status billImage title category amount expenseDate description vendor paymentMethod receiptNumber')
    .lean();
  if (!current) throw httpError(404, 'Expense not found.');
  if (current.status !== EXPENSE_STATUSES.PENDING) {
    throw httpError(409, 'Only pending expenses can be changed.');
  }

  const duplicateWarning = await findPotentialDuplicateWarning(
    userId,
    { ...current, ...updates },
    expenseId
  );

  const newBillImage = billImageFile ? await uploadBillImage(billImageFile) : undefined;
  const previousPublicId = current?.billImage?.publicId;
  let stagedCleanup;
  try {
    if (previousPublicId && changesImage) {
      stagedCleanup = await stageImageCleanup(
        previousPublicId,
        billImageFile ? 'REPLACED' : 'REMOVED',
        current._id
      );
    }
  } catch (error) {
    if (newBillImage?.publicId) await cleanupImage(newBillImage.publicId, 'UPLOAD_ROLLBACK', current?._id);
    throw error;
  }

  if (newBillImage) updates.billImage = newBillImage;
  if (removeImage) updates.billImage = undefined;

  const filter = { _id: expenseId, user: userId, status: EXPENSE_STATUSES.PENDING };
  if (changesImage) {
    filter['billImage.publicId'] = previousPublicId || { $exists: false };
  }

  let expense;
  try {
    const $set = { ...updates };
    delete $set.billImage;
    const update = { $set };
    if (newBillImage) update.$set.billImage = newBillImage;
    if (removeImage) update.$unset = { billImage: 1 };
    expense = await Expense.findOneAndUpdate(filter, update, { new: true, runValidators: true })
      .select(SAFE_EXPENSE_FIELDS).lean();
  } catch (error) {
    await removeStagedCleanup(stagedCleanup).catch(() => {});
    if (newBillImage?.publicId) await cleanupImage(newBillImage.publicId, 'UPLOAD_ROLLBACK', current?._id);
    throw error;
  }

  if (!expense) {
    await removeStagedCleanup(stagedCleanup).catch(() => {});
    if (newBillImage?.publicId) await cleanupImage(newBillImage.publicId, 'UPLOAD_ROLLBACK', current?._id);
    await throwExpenseMutationError(expenseId, userId);
  }

  if (stagedCleanup) {
    await cleanupImage(previousPublicId, billImageFile ? 'REPLACED' : 'REMOVED', current._id, stagedCleanup);
  }
  return { expense: toSafeExpense(expense), duplicateWarning };
}

export async function deletePendingExpense(expenseId, userId) {
  const current = await Expense.findOne({ _id: expenseId, user: userId }).select('_id status billImage').lean();
  if (!current) throw httpError(404, 'Expense not found.');
  if (current.status !== EXPENSE_STATUSES.PENDING) {
    throw httpError(409, 'Only pending expenses can be changed.');
  }

  let stagedCleanup;
  if (current.billImage?.publicId) {
    stagedCleanup = await stageImageCleanup(current.billImage.publicId, 'EXPENSE_DELETED', current._id);
  }

  const deleted = await Expense.findOneAndDelete({
    _id: expenseId,
    user: userId,
    status: EXPENSE_STATUSES.PENDING,
    ...(current.billImage?.publicId
      ? { 'billImage.publicId': current.billImage.publicId }
      : { 'billImage.publicId': { $exists: false } })
  }).select('_id').lean();

  if (!deleted) {
    await removeStagedCleanup(stagedCleanup).catch(() => {});
    await throwExpenseMutationError(expenseId, userId);
  }
  if (stagedCleanup) {
    await cleanupImage(current.billImage.publicId, 'EXPENSE_DELETED', current._id, stagedCleanup);
  }
  return deleted._id.toString();
}
