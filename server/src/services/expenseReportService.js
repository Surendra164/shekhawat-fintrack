import Expense from '../models/Expense.js';
import User from '../models/User.js';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AMOUNT,
  PAYMENT_METHODS
} from '../constants/expense.js';
import { ROLES } from '../constants/roles.js';
import { createValidExpenseMatch, MONTH_NAMES } from './expenseAnalyticsService.js';

function createReportExpenseMatch(query) {
  const match = {
    title: { $type: 'string', $regex: /\S/ },
    category: { $in: Object.values(EXPENSE_CATEGORIES) },
    amount: { $gt: 0, $lte: MAX_EXPENSE_AMOUNT },
    expenseDate: { $type: 'date' },
    paymentMethod: { $in: Object.values(PAYMENT_METHODS) },
    status: { $in: Object.values(EXPENSE_STATUSES) }
  };
  if (query.startDate) match.expenseDate.$gte = query.startDate;
  if (query.endDate) {
    match.expenseDate.$lt = new Date(query.endDate.getTime() + 24 * 60 * 60 * 1000);
  }
  if (query.category) match.category = query.category;
  if (query.status) match.status = query.status;
  return match;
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
    rejectedExpenseAmount: 0
  };
}

function statusAmount(status) {
  return { $sum: { $cond: [{ $eq: ['$status', status] }, '$amount', 0] } };
}

function statusCount(status) {
  return { $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } };
}

function createExpenseReportBasePipeline(query) {
  const match = createValidExpenseMatch({ role: ROLES.ADMIN }, query);
  if (query.category) match.category = query.category;
  if (query.status) match.status = query.status;
  return [
    { $match: match },
    {
      $lookup: {
        from: User.collection.name,
        let: { employeeUserId: '$user' },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$_id', '$$employeeUserId'] },
              deletedAt: { $exists: false }
            }
          },
          ...(query.employeeId ? [{ $match: { employeeId: query.employeeId } }] : []),
          ...(query.department ? [{ $match: { department: query.department } }] : []),
          { $project: { _id: 0, fullName: 1, employeeId: 1, department: 1, designation: 1 } }
        ],
        as: 'employee'
      }
    },
    { $unwind: '$employee' },
    { $sort: { createdAt: -1, _id: -1 } },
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
        status: 1,
        submittedAt: '$createdAt',
        managerComment: { $ifNull: ['$managerComment', null] },
        reviewedAt: { $ifNull: ['$reviewedAt', null] },
        employee: 1
      }
    }
  ];
}

export async function getExpenseReport(query) {
  const skip = (query.page - 1) * query.limit;

  const [result = { expenses: [], summary: [] }] = await Expense.aggregate([
    ...createExpenseReportBasePipeline(query).slice(0, 3),
    {
      $facet: {
        expenses: [
          { $sort: { createdAt: -1, _id: -1 } },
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
              status: 1,
              submittedAt: '$createdAt',
              managerComment: { $ifNull: ['$managerComment', null] },
              reviewedAt: { $ifNull: ['$reviewedAt', null] },
              employee: 1
            }
          }
        ],
        summary: [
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
              rejectedExpenseAmount: statusAmount(EXPENSE_STATUSES.REJECTED)
            }
          },
          { $project: { _id: 0 } }
        ]
      }
    }
  ]);

  const summary = result.summary[0] || zeroSummary();
  return {
    expenses: result.expenses,
    summary,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems: summary.totalExpenseCount,
      totalPages: Math.ceil(summary.totalExpenseCount / query.limit)
    }
  };
}

const MAX_EXPORT_ROWS = 10_000;

export async function getExpenseReportExportRows(query) {
  const rows = await Expense.aggregate([
    ...createExpenseReportBasePipeline(query),
    { $limit: MAX_EXPORT_ROWS + 1 }
  ]);
  if (rows.length > MAX_EXPORT_ROWS) {
    const error = new Error(`The export exceeds the ${MAX_EXPORT_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`);
    error.statusCode = 413;
    throw error;
  }
  return rows;
}

function employeeStatusCount(status) {
  return { $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } };
}

function employeeStatusAmount(status) {
  return { $sum: { $cond: [{ $eq: ['$status', status] }, '$amount', 0] } };
}

function zeroEmployeeExpenseStats() {
  return {
    totalExpenseCount: 0,
    totalExpenseAmount: 0,
    pendingExpenseCount: 0,
    pendingExpenseAmount: 0,
    approvedExpenseCount: 0,
    approvedExpenseAmount: 0,
    rejectedExpenseCount: 0,
    rejectedExpenseAmount: 0
  };
}

export async function getEmployeeExpenseReport(query) {
  const expenseMatch = createReportExpenseMatch(query);

  const sortFields = {
    totalAmount: 'totalExpenseAmount',
    totalCount: 'totalExpenseCount',
    employeeName: 'employee.fullName'
  };
  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortFields[query.sortBy]]: direction, _id: 1 };
  const skip = (query.page - 1) * query.limit;

  const [result = { employees: [], metadata: [] }] = await User.aggregate([
    {
      $match: {
        role: ROLES.USER,
        deletedAt: { $exists: false },
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
        ...(query.department ? { department: query.department } : {})
      }
    },
    {
      $lookup: {
        from: Expense.collection.name,
        let: { employeeObjectId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$user', '$$employeeObjectId'] }, ...expenseMatch } },
          {
            $group: {
              _id: null,
              totalExpenseCount: { $sum: 1 },
              totalExpenseAmount: { $sum: '$amount' },
              pendingExpenseCount: employeeStatusCount(EXPENSE_STATUSES.PENDING),
              pendingExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.PENDING),
              approvedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.APPROVED),
              approvedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.APPROVED),
              rejectedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.REJECTED),
              rejectedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.REJECTED)
            }
          },
          { $project: { _id: 0 } }
        ],
        as: 'expenseStats'
      }
    },
    {
      $set: {
        employee: {
          fullName: '$fullName',
          employeeId: { $ifNull: ['$employeeId', null] },
          department: '$department',
          designation: '$designation'
        },
        ...Object.fromEntries(Object.keys(zeroEmployeeExpenseStats()).map((field) => [
          field,
          { $ifNull: [{ $arrayElemAt: [`$expenseStats.${field}`, 0] }, 0] }
        ]))
      }
    },
    { $unset: ['expenseStats', 'fullName', 'employeeId', 'department', 'designation', 'email', 'password', 'status', 'tokenVersion', 'deletedAt', 'phoneNumber', 'createdAt', 'updatedAt'] },
    {
      $facet: {
        employees: [
          { $sort: sort },
          { $skip: skip },
          { $limit: query.limit },
          {
            $project: {
              _id: 0,
              employee: 1,
              totalExpenseCount: 1,
              totalExpenseAmount: 1,
              pendingExpenseCount: 1,
              pendingExpenseAmount: 1,
              approvedExpenseCount: 1,
              approvedExpenseAmount: 1,
              rejectedExpenseCount: 1,
              rejectedExpenseAmount: 1
            }
          }
        ],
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

export async function getDepartmentExpenseReport(query) {
  const expenseMatch = createReportExpenseMatch(query);
  const sortFields = {
    totalAmount: 'totalExpenseAmount',
    totalCount: 'totalExpenseCount',
    department: 'department'
  };
  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortFields[query.sortBy]]: direction, _id: 1 };
  const skip = (query.page - 1) * query.limit;

  const [result = { departments: [], metadata: [] }] = await User.aggregate([
    {
      $match: {
        role: ROLES.USER,
        deletedAt: { $exists: false },
        ...(query.department ? { department: query.department } : {})
      }
    },
    {
      $group: {
        _id: '$department',
        employeeCount: { $sum: 1 },
        employeeIds: { $push: '$_id' }
      }
    },
    {
      $lookup: {
        from: Expense.collection.name,
        let: { departmentEmployeeIds: '$employeeIds' },
        pipeline: [
          {
            $match: {
              $expr: { $in: ['$user', '$$departmentEmployeeIds'] },
              ...expenseMatch
            }
          },
          {
            $group: {
              _id: null,
              totalExpenseCount: { $sum: 1 },
              totalExpenseAmount: { $sum: '$amount' },
              pendingExpenseCount: employeeStatusCount(EXPENSE_STATUSES.PENDING),
              pendingExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.PENDING),
              approvedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.APPROVED),
              approvedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.APPROVED),
              rejectedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.REJECTED),
              rejectedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.REJECTED)
            }
          },
          { $project: { _id: 0 } }
        ],
        as: 'expenseStats'
      }
    },
    {
      $set: {
        department: '$_id',
        ...Object.fromEntries([
          'totalExpenseCount', 'totalExpenseAmount',
          'pendingExpenseCount', 'pendingExpenseAmount',
          'approvedExpenseCount', 'approvedExpenseAmount',
          'rejectedExpenseCount', 'rejectedExpenseAmount'
        ].map((field) => [
          field,
          { $ifNull: [{ $arrayElemAt: [`$expenseStats.${field}`, 0] }, 0] }
        ]))
      }
    },
    { $unset: ['employeeIds', 'expenseStats'] },
    {
      $facet: {
        departments: [
          { $sort: sort },
          { $skip: skip },
          { $limit: query.limit },
          {
            $project: {
              _id: 0,
              department: 1,
              employeeCount: 1,
              totalExpenseCount: 1,
              totalExpenseAmount: 1,
              pendingExpenseCount: 1,
              pendingExpenseAmount: 1,
              approvedExpenseCount: 1,
              approvedExpenseAmount: 1,
              rejectedExpenseCount: 1,
              rejectedExpenseAmount: 1
            }
          }
        ],
        metadata: [{ $count: 'totalItems' }]
      }
    }
  ]);

  const totalItems = result.metadata[0]?.totalItems || 0;
  return {
    departments: result.departments,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}

function reviewMetricsGroup() {
  return {
    totalExpenseCount: { $sum: 1 },
    totalExpenseAmount: { $sum: '$amount' },
    pendingExpenseCount: employeeStatusCount(EXPENSE_STATUSES.PENDING),
    pendingExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.PENDING),
    approvedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.APPROVED),
    approvedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.APPROVED),
    rejectedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.REJECTED),
    rejectedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.REJECTED)
  };
}

function zeroPeriodMetrics() {
  return {
    totalExpenseCount: 0,
    totalExpenseAmount: 0,
    pendingExpenseCount: 0,
    pendingExpenseAmount: 0,
    approvedExpenseCount: 0,
    approvedExpenseAmount: 0,
    rejectedExpenseCount: 0,
    rejectedExpenseAmount: 0
  };
}

function employeeExpenseLookup(query) {
  return {
    $lookup: {
      from: User.collection.name,
      let: { employeeUserId: '$user' },
      pipeline: [
        {
          $match: {
            $expr: { $eq: ['$_id', '$$employeeUserId'] },
            role: ROLES.USER,
            deletedAt: { $exists: false },
            ...(query.employeeId ? { employeeId: query.employeeId } : {}),
            ...(query.department ? { department: query.department } : {})
          }
        },
        { $project: { _id: 1 } }
      ],
      as: 'reportEmployee'
    }
  };
}

async function aggregateExpensePeriods(query, period) {
  const expenseMatch = createReportExpenseMatch(query);
  if (query.year !== undefined) {
    expenseMatch.expenseDate.$gte = new Date(Date.UTC(query.year, 0, 1));
    expenseMatch.expenseDate.$lt = new Date(Date.UTC(query.year + 1, 0, 1));
  }

  const periodId = period === 'month'
    ? { year: { $year: '$expenseDate' }, month: { $month: '$expenseDate' } }
    : { year: { $year: '$expenseDate' } };
  return Expense.aggregate([
    { $match: expenseMatch },
    employeeExpenseLookup(query),
    { $unwind: '$reportEmployee' },
    {
      $group: {
        _id: periodId,
        ...reviewMetricsGroup()
      }
    },
    { $sort: period === 'month' ? { '_id.year': 1, '_id.month': 1 } : { '_id.year': 1 } }
  ]);
}

function monthKey(year, month) {
  return `${year}-${month}`;
}

function makeMonthPeriod(year, month, metrics = zeroPeriodMetrics()) {
  const safeMetrics = Object.fromEntries(Object.keys(zeroPeriodMetrics()).map((field) => [field, metrics[field] ?? 0]));
  return { year, month, monthName: MONTH_NAMES[month - 1], ...safeMetrics };
}

function getKnownMonthRange(query) {
  if (query.year !== undefined) return { startYear: query.year, startMonth: 1, endYear: query.year, endMonth: 12 };
  if (!query.startDate || !query.endDate) return null;
  return {
    startYear: query.startDate.getUTCFullYear(),
    startMonth: query.startDate.getUTCMonth() + 1,
    endYear: query.endDate.getUTCFullYear(),
    endMonth: query.endDate.getUTCMonth() + 1
  };
}

export async function getMonthlyExpenseReport(query) {
  const grouped = await aggregateExpensePeriods(query, 'month');
  const byMonth = new Map(grouped.map((entry) => [monthKey(entry._id.year, entry._id.month), entry]));
  const knownRange = getKnownMonthRange(query);
  const periods = [];

  if (knownRange) {
    let year = knownRange.startYear;
    let month = knownRange.startMonth;
    while (year < knownRange.endYear || (year === knownRange.endYear && month <= knownRange.endMonth)) {
      const entry = byMonth.get(monthKey(year, month));
      periods.push(makeMonthPeriod(year, month, entry || zeroPeriodMetrics()));
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
  } else {
    for (const entry of grouped) {
      periods.push(makeMonthPeriod(entry._id.year, entry._id.month, entry));
    }
  }

  return {
    ...(query.year !== undefined ? { year: query.year } : {}),
    months: periods
  };
}

function makeYearPeriod(year, metrics = zeroPeriodMetrics()) {
  const safeMetrics = Object.fromEntries(Object.keys(zeroPeriodMetrics()).map((field) => [field, metrics[field] ?? 0]));
  return { year, ...safeMetrics };
}

export async function getYearlyExpenseReport(query) {
  const grouped = await aggregateExpensePeriods(query, 'year');
  const byYear = new Map(grouped.map((entry) => [entry._id.year, entry]));
  let years;

  if (query.year !== undefined) {
    years = [makeYearPeriod(query.year, byYear.get(query.year) || zeroPeriodMetrics())];
  } else if (query.startDate && query.endDate) {
    years = [];
    for (let year = query.startDate.getUTCFullYear(); year <= query.endDate.getUTCFullYear(); year += 1) {
      years.push(makeYearPeriod(year, byYear.get(year) || zeroPeriodMetrics()));
    }
  } else {
    years = grouped.map((entry) => makeYearPeriod(entry._id.year, entry));
  }

  return { years };
}

function roundPercentage(count, totalCount) {
  return totalCount === 0 ? 0 : Math.round((count / totalCount) * 10_000) / 100;
}

export async function getFinancialSummaryReport(query) {
  const [result] = await Expense.aggregate([
    { $match: createReportExpenseMatch(query) },
    employeeExpenseLookup(query),
    { $unwind: '$reportEmployee' },
    {
      $group: {
        _id: null,
        totalExpenseCount: { $sum: 1 },
        totalExpenseAmount: { $sum: '$amount' },
        averageExpenseAmount: { $avg: '$amount' },
        highestExpenseAmount: { $max: '$amount' },
        lowestExpenseAmount: { $min: '$amount' },
        pendingExpenseCount: employeeStatusCount(EXPENSE_STATUSES.PENDING),
        pendingExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.PENDING),
        approvedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.APPROVED),
        approvedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.APPROVED),
        rejectedExpenseCount: employeeStatusCount(EXPENSE_STATUSES.REJECTED),
        rejectedExpenseAmount: employeeStatusAmount(EXPENSE_STATUSES.REJECTED)
      }
    },
    { $project: { _id: 0 } }
  ]);

  const totalExpenseCount = result?.totalExpenseCount || 0;
  const totalExpenseAmount = result?.totalExpenseAmount || 0;
  const pendingExpenseCount = result?.pendingExpenseCount || 0;
  const pendingExpenseAmount = result?.pendingExpenseAmount || 0;
  const approvedExpenseCount = result?.approvedExpenseCount || 0;
  const approvedExpenseAmount = result?.approvedExpenseAmount || 0;
  const rejectedExpenseCount = result?.rejectedExpenseCount || 0;
  const rejectedExpenseAmount = result?.rejectedExpenseAmount || 0;

  return {
    overall: {
      totalExpenseCount,
      totalExpenseAmount,
      averageExpenseAmount: result?.averageExpenseAmount || 0,
      highestExpenseAmount: result?.highestExpenseAmount || 0,
      lowestExpenseAmount: result?.lowestExpenseAmount || 0
    },
    statusSummary: {
      pending: {
        count: pendingExpenseCount,
        amount: pendingExpenseAmount,
        percentage: roundPercentage(pendingExpenseCount, totalExpenseCount)
      },
      approved: {
        count: approvedExpenseCount,
        amount: approvedExpenseAmount,
        percentage: roundPercentage(approvedExpenseCount, totalExpenseCount)
      },
      rejected: {
        count: rejectedExpenseCount,
        amount: rejectedExpenseAmount,
        percentage: roundPercentage(rejectedExpenseCount, totalExpenseCount)
      }
    },
    financialMetrics: {
      pendingAmount: pendingExpenseAmount,
      approvedAmount: approvedExpenseAmount,
      rejectedAmount: rejectedExpenseAmount
    },
    filters: {
      startDate: query.startDate?.toISOString().slice(0, 10) || null,
      endDate: query.endDate?.toISOString().slice(0, 10) || null,
      department: query.department || null,
      employeeId: query.employeeId || null,
      category: query.category || null,
      status: query.status || null
    }
  };
}
