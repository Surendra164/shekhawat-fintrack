import { Router } from 'express';
import {
  getUnreadNotificationCountController,
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController
} from '../controllers/notificationController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  emptyNotificationBodySchema,
  listNotificationsQuerySchema,
  notificationIdParamsSchema
} from '../validators/notificationValidator.js';

const router = Router();
router.use(authenticateToken);
router.get('/unread-count', getUnreadNotificationCountController);
router.patch('/read-all', validateRequest(emptyNotificationBodySchema), markAllNotificationsReadController);
router.get('/', validateRequest(listNotificationsQuerySchema, 'query'), listNotificationsController);
router.patch(
  '/:id/read',
  validateRequest(notificationIdParamsSchema, 'params'),
  validateRequest(emptyNotificationBodySchema),
  markNotificationReadController
);

export default router;
