import { Router } from 'express';
import {
  createUserController,
  deleteUserController,
  getUserController,
  listUsersController,
  updateUserController,
  updateUserStatusController
} from '../controllers/userController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  updateUserStatusSchema,
  userIdParamsSchema
} from '../validators/userValidator.js';
import { ROLES } from '../constants/roles.js';

const router = Router();
const adminOnly = [authenticateToken, authorizeRoles(ROLES.ADMIN)];

router.use(...adminOnly);
router.post('/', validateRequest(createUserSchema), createUserController);
router.get('/', validateRequest(listUsersQuerySchema, 'query'), listUsersController);
router.get('/:id', validateRequest(userIdParamsSchema, 'params'), getUserController);
router.patch('/:id/status', validateRequest(userIdParamsSchema, 'params'), validateRequest(updateUserStatusSchema), updateUserStatusController);
router.patch('/:id', validateRequest(userIdParamsSchema, 'params'), validateRequest(updateUserSchema), updateUserController);
router.delete('/:id', validateRequest(userIdParamsSchema, 'params'), deleteUserController);

export default router;
