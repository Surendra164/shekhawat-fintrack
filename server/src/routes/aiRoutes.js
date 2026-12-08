import { Router } from 'express';
import { createExpenseEstimateController } from '../controllers/aiExpenseEstimateController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { aiExpenseEstimateRateLimit } from '../middleware/aiRateLimit.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../constants/roles.js';
import { aiExpenseEstimateBodySchema } from '../validators/aiExpenseEstimateValidator.js';
import { getExpenseInsightsController } from '../controllers/aiExpenseInsightsController.js';
import { aiExpenseInsightsRateLimit } from '../middleware/aiRateLimit.js';
import { aiExpenseInsightsQuerySchema } from '../validators/aiExpenseInsightsValidator.js';
import { createManagerSummaryController } from '../controllers/aiManagerSummaryController.js';
import { aiManagerSummaryRateLimit } from '../middleware/aiRateLimit.js';
import { aiManagerSummaryBodySchema } from '../validators/aiManagerSummaryValidator.js';

const router = Router();

router.post(
  '/expense-estimate',
  authenticateToken,
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(aiExpenseEstimateBodySchema),
  aiExpenseEstimateRateLimit,
  createExpenseEstimateController
);

router.get(
  '/expense-insights',
  authenticateToken,
  authorizeRoles(ROLES.USER, ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(aiExpenseInsightsQuerySchema, 'query'),
  aiExpenseInsightsRateLimit,
  getExpenseInsightsController
);

router.post(
  '/manager-summary',
  authenticateToken,
  authorizeRoles(ROLES.MANAGER, ROLES.ADMIN),
  validateRequest(aiManagerSummaryBodySchema),
  aiManagerSummaryRateLimit,
  createManagerSummaryController
);

export default router;
