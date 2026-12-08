import { Router } from 'express';
import { getOrganizationSettingsController, patchOrganizationSettingsController } from '../controllers/organizationSettingsController.js';
import { authenticateToken } from '../middleware/authenticateToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ROLES } from '../constants/roles.js';
import { organizationSettingsPatchSchema } from '../validators/organizationSettingsValidator.js';

const router = Router();
router.use(authenticateToken, authorizeRoles(ROLES.ADMIN));
router.get('/', getOrganizationSettingsController);
router.patch('/', validateRequest(organizationSettingsPatchSchema), patchOrganizationSettingsController);

export default router;
