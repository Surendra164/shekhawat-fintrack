import { Router } from 'express';
import {
  getEmployeeExpenseReportController,
  getDepartmentExpenseReportController,
  getMonthlyExpenseReportController,
  getYearlyExpenseReportController,
  getFinancialSummaryReportController,
  getExpenseReportController,
  exportExpenseReportCsvController,
  exportExpenseReportExcelController
} from '../controllers/expenseReportController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../constants/roles.js';
import {
  employeeReportQuerySchema,
  departmentReportQuerySchema,
  expenseReportQuerySchema,
  monthlyReportQuerySchema,
  yearlyReportQuerySchema,
  financialSummaryQuerySchema,
  expenseReportExportQuerySchema
} from '../validators/expenseReportValidator.js';

const router = Router();

router.use(authenticateToken);
router.get(
  '/expenses',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(expenseReportQuerySchema, 'query'),
  getExpenseReportController
);
router.get(
  '/expenses/export/csv',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(expenseReportExportQuerySchema, 'query'),
  exportExpenseReportCsvController
);
router.get(
  '/expenses/export/excel',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(expenseReportExportQuerySchema, 'query'),
  exportExpenseReportExcelController
);
router.get(
  '/employees',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(employeeReportQuerySchema, 'query'),
  getEmployeeExpenseReportController
);
router.get(
  '/departments',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(departmentReportQuerySchema, 'query'),
  getDepartmentExpenseReportController
);
router.get(
  '/monthly',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(monthlyReportQuerySchema, 'query'),
  getMonthlyExpenseReportController
);
router.get(
  '/yearly',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(yearlyReportQuerySchema, 'query'),
  getYearlyExpenseReportController
);
router.get(
  '/financial-summary',
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  validateRequest(financialSummaryQuerySchema, 'query'),
  getFinancialSummaryReportController
);

export default router;
