import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import User from '../models/User.js';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AMOUNT,
  PAYMENT_METHODS
} from '../constants/expense.js';
import { ROLES } from '../constants/roles.js';
import { logDevelopmentErrorDiagnostic } from '../utils/developmentErrorDiagnostic.js';

export const MONTH_NAMES = Object.freeze([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]);

export function createValidExpenseMatch(user, query = {}) {
  const match = {
    user: { $type: 'objectId' },
    title: { $type: 'string', $regex: /\S/ },
    category: { $in: Object.values(EXPENSE_CATEGORIES) },
    amount: { $gt: 0, $lte: MAX_EXPENSE_AMOUNT },
    expenseDate: { $type: 'date' },
    paymentMethod: { $in: Object.values(PAYMENT_METHODS) },
    status: { $in: Object.values(EXPENSE_STATUSES) }
  };

  if (user.role === ROLES.USER) {
    match.user = new mongoose.Types.ObjectId(user.id);
  }

  if (query.startDate || query.endDate) {
    match.expenseDate = { $type: 'date' };
    if (query.startDate) match.expenseDate.$gte = query.startDate;
    if (query.endDate) {
      match.expenseDate.$lt = new Date(query.endDate.getTime() + 24 * 60 * 60 * 1000);
    }
  }

  return match;
}

function statusAmount(status) {
  return {
    $sum: {
      $cond: [{ $eq: ['$status', status] }, '$amount', 0]
    }
  };
}

function statusCount(status) {
  return {
    $sum: {
      $cond: [{ $eq: ['$status', status] }, 1, 0]
    }
  };
}

function zeroSummary() {
  return {
    totalExpenseCount: 0,
    totalExpenseAmount: 0,
    pendingExpenseCount: 0,
    pendingExpenseAmount: 0,
    approvedExpenseCount: 0,
    approvedExpenseAmount: 0,
    rejectedExpenseCount: 0,
    rejectedExpenseAmount: 0,
    averageExpenseAmount: 0
  };
}

export async function getExpenseSummary(user, query) {
  const [summary] = await Expense.aggregate([
    { $match: createValidExpenseMatch(user, query) },
    {
      $group: {
        _id: null,
        totalExpenseCount: { $sum: 1 },
        totalExpenseAmount: { $sum: '$amount' },
        pendingExpenseCount: statusCount(EXPENSE_STATUSES.PENDING),
        pendingExpenseAmount: statusAmount(EXPENSE_STATUSES.PENDING),
        approvedExpenseCount: statusCount(EXPENSE_STATUSES.APPROVED),
        approvedExpenseAmount: statusAmount(EXPENSE_STATUSES.APPROVED),
        rejectedExpenseCount: statusCount(EXPENSE_STATUSES.REJECTED),
        rejectedExpenseAmount: statusAmount(EXPENSE_STATUSES.REJECTED),
        averageExpenseAmount: { $avg: '$amount' }
      }
    },
    { $project: { _id: 0 } }
  ]);

  return summary || zeroSummary();
}

export async function getExpenseCategoriesAnalytics(user, query) {
  const [result = { categoryTotals: [], grandTotal: [] }] = await Expense.aggregate([
    { $match: createValidExpenseMatch(user, query) },
    {
      $facet: {
        categoryTotals: [
          {
            $group: {
              _id: '$category',
              expenseCount: { $sum: 1 },
              totalAmount: { $sum: '$amount' }
            }
          }
        ],
        grandTotal: [{ $group: { _id: null, totalAmount: { $sum: '$amount' } } }]
      }
    }
  ]);

  const totalExpenseAmount = result.grandTotal[0]?.totalAmount || 0;
  const byCategory = new Map(result.categoryTotals.map((entry) => [entry._id, entry]));
  const categories = Object.values(EXPENSE_CATEGORIES).map((category) => {
    const entry = byCategory.get(category);
    const totalAmount = entry?.totalAmount || 0;
    return {
      category,
      expenseCount: entry?.expenseCount || 0,
      totalAmount,
      percentageOfTotal: totalExpenseAmount > 0
        ? Math.round((totalAmount / totalExpenseAmount) * 10_000) / 100
        : 0
    };
  });

  return { totalExpenseAmount, categories };
}

export async function getMonthlyExpenseAnalytics(user, query) {
  const year = query.year ?? new Date().getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const nextYearStart = new Date(Date.UTC(year + 1, 0, 1));
  let monthlyTotals;
  try {
    monthlyTotals = await Expense.aggregate([
      {
        $match: {
          ...createValidExpenseMatch(user),
          expenseDate: { $type: 'date', $gte: yearStart, $lt: nextYearStart }
        }
      },
      {
        $group: {
          _id: { year: { $year: '$expenseDate' }, month: { $month: '$expenseDate' } },
          totalExpenseCount: { $sum: 1 },
          totalExpenseAmount: { $sum: '$amount' },
          pendingAmount: statusAmount(EXPENSE_STATUSES.PENDING),
          approvedAmount: statusAmount(EXPENSE_STATUSES.APPROVED),
          rejectedAmount: statusAmount(EXPENSE_STATUSES.REJECTED)
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);
  } catch (error) {
    logDevelopmentErrorDiagnostic('Monthly expense analytics MongoDB aggregation failed', error);
    throw error;
  }

  const byMonth = new Map(monthlyTotals.map((entry) => [entry._id.month, entry]));
  const months = MONTH_NAMES.map((monthName, index) => {
    const month = index + 1;
    const entry = byMonth.get(month);
    return {
      month,
      monthName,
      year,
      totalExpenseCount: entry?.totalExpenseCount || 0,
      totalExpenseAmount: entry?.totalExpenseAmount || 0,
      pendingAmount: entry?.pendingAmount || 0,
      approvedAmount: entry?.approvedAmount || 0,
      rejectedAmount: entry?.rejectedAmount || 0
    };
  });

  return { year, months };
}

export async function getEmployeeExpenseAnalytics(user, query) {
  const match = createValidExpenseMatch(user, query);
  if (query.employeeId) {
    const employee = await User.findOne({ employeeId: query.employeeId }).select('_id').lean();
    if (!employee) {
      return {
        employees: [],
        pagination: { page: query.page, limit: query.limit, totalItems: 0, totalPages: 0 }
      };
    }
    match.user = employee._id;
  }

  const skip = (query.page - 1) * query.limit;
  const [result = { employees: [], metadata: [] }] = await Expense.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$user',
        totalExpenseCount: { $sum: 1 },
        totalExpenseAmount: { $sum: '$amount' },
        pendingAmount: statusAmount(EXPENSE_STATUSES.PENDING),
        approvedAmount: statusAmount(EXPENSE_STATUSES.APPROVED),
        rejectedAmount: statusAmount(EXPENSE_STATUSES.REJECTED)
      }
    },
    {
      $lookup: {
        from: User.collection.name,
        let: { employeeObjectId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$employeeObjectId'] } } },
          { $project: { _id: 0, employeeId: 1, fullName: 1 } }
        ],
        as: 'employee'
      }
    },
    { $unwind: '$employee' },
    {
      $project: {
        _id: 0,
        employeeId: { $ifNull: ['$employee.employeeId', null] },
        employeeName: '$employee.fullName',
        totalExpenseCount: 1,
        totalExpenseAmount: 1,
        pendingAmount: 1,
        approvedAmount: 1,
        rejectedAmount: 1
      }
    },
    { $sort: { totalExpenseAmount: -1, employeeName: 1 } },
    {
      $facet: {
        employees: [{ $skip: skip }, { $limit: query.limit }],
        metadata: [{ $count: 'totalItems' }]
      }
    }
  ]);

  const totalItems = result.metadata[0]?.totalItems || 0;
  return {
    employees: result.employees,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}
