import { Router } from 'express';
import { globalSearchController } from '../controllers/searchController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { globalSearchQuerySchema } from '../validators/searchValidator.js';

const router = Router();
router.get('/', authenticateToken, validateRequest(globalSearchQuerySchema, 'query'), globalSearchController);

export default router;
