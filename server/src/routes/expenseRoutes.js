import { Router } from 'express';
import {
  getExpenseController,
  getExpenseReviewDetailsController,
  approvePendingExpenseController,
  rejectPendingExpenseController,
  getExpenseReviewHistoryController,
  listMyExpenseReviewStatusesController,
  listExpensesController,
  listPendingExpensesForReviewController,
  submitExpenseController,
  updateExpenseController,
  deleteExpenseController
} from '../controllers/expenseController.js';
import {
  getEmployeeExpenseAnalyticsController,
  getExpenseCategoriesController,
  getExpenseSummaryController,
  getMonthlyExpenseAnalyticsController
} from '../controllers/expenseAnalyticsController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../constants/roles.js';
import {
  employeeExpenseAnalyticsQuerySchema,
  expenseAnalyticsDateRangeSchema,
  monthlyExpenseAnalyticsQuerySchema
} from '../validators/expenseAnalyticsValidator.js';
import { receiveBillImage, rejectConflictingBillImageAction, validateBillImage } from '../middleware/expenseUpload.js';
import {
  createExpenseSchema,
  approveExpenseBodySchema,
  expenseIdParamsSchema,
  listExpensesQuerySchema,
  myReviewStatusQuerySchema,
  pendingReviewQuerySchema,
  rejectExpenseBodySchema,
  reviewExpenseIdParamsSchema,
  updateExpenseSchema
} from '../validators/expenseValidator.js';

const router = Router();

router.use(authenticateToken);

router.get(
  '/review/pending',
  authorizeRoles(ROLES.MANAGER),
  validateRequest(pendingReviewQuerySchema, 'query'),
  listPendingExpensesForReviewController
);
router.get(
  '/my/review-status',
  authorizeRoles(ROLES.USER),
  validateRequest(myReviewStatusQuerySchema, 'query'),
  listMyExpenseReviewStatusesController
);
router.get(
  '/review/:expenseId',
  authorizeRoles(ROLES.MANAGER),
  validateRequest(reviewExpenseIdParamsSchema, 'params'),
  getExpenseReviewDetailsController
);
router.patch(
  '/review/:expenseId/approve',
  authorizeRoles(ROLES.MANAGER),
  validateRequest(reviewExpenseIdParamsSchema, 'params'),
  validateRequest(approveExpenseBodySchema),
  approvePendingExpenseController
);
router.patch(
  '/review/:expenseId/reject',
  authorizeRoles(ROLES.MANAGER),
  validateRequest(reviewExpenseIdParamsSchema, 'params'),
  validateRequest(rejectExpenseBodySchema),
  rejectPendingExpenseController
);

router.get(
  '/:expenseId/review-history',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(reviewExpenseIdParamsSchema, 'params'),
  getExpenseReviewHistoryController
);

router.get(
  '/analytics/summary',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(expenseAnalyticsDateRangeSchema, 'query'),
  getExpenseSummaryController
);
router.get(
  '/analytics/categories',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(expenseAnalyticsDateRangeSchema, 'query'),
  getExpenseCategoriesController
);
router.get(
  '/analytics/monthly',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(monthlyExpenseAnalyticsQuerySchema, 'query'),
  getMonthlyExpenseAnalyticsController
);
router.get(
  '/analytics/employees',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(employeeExpenseAnalyticsQuerySchema, 'query'),
  getEmployeeExpenseAnalyticsController
);

router.post(
  '/',
  authorizeRoles(ROLES.USER),
  receiveBillImage,
  validateBillImage,
  validateRequest(createExpenseSchema),
  submitExpenseController
);
router.get(
  '/',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(listExpensesQuerySchema, 'query'),
  listExpensesController
);
router.get(
  '/:id',
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(expenseIdParamsSchema, 'params'),
  getExpenseController
);
router.patch(
  '/:id',
  authorizeRoles(ROLES.USER),
  receiveBillImage,
  validateBillImage,
  rejectConflictingBillImageAction,
  validateRequest(expenseIdParamsSchema, 'params'),
  validateRequest(updateExpenseSchema),
  updateExpenseController
);
router.delete(
  '/:id',
  authorizeRoles(ROLES.USER),
  validateRequest(expenseIdParamsSchema, 'params'),
  deleteExpenseController
);

export default router;
