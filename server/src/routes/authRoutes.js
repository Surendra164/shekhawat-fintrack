import { Router } from 'express';
import {
  bootstrapAdminController,
  currentUserController,
  loginController
} from '../controllers/authController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { bootstrapRateLimit, loginRateLimit } from '../middleware/loginRateLimit.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { bootstrapAdminSchema, loginSchema } from '../validators/authValidator.js';

const router = Router();

router.post('/bootstrap-admin', bootstrapRateLimit, validateRequest(bootstrapAdminSchema), bootstrapAdminController);
router.post('/login', loginRateLimit, validateRequest(loginSchema), loginController);
router.get('/me', authenticateToken, currentUserController);

export default router;
