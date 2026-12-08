import { getOrganizationSettings, updateOrganizationSettings } from '../services/organizationSettingsService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getOrganizationSettingsController = asyncHandler(async (_req, res) => {
  const settings = await getOrganizationSettings();
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Organization settings retrieved.',
    data: settings
  }));
});

export const patchOrganizationSettingsController = asyncHandler(async (req, res) => {
  const settings = await updateOrganizationSettings(req.validated.body, req.user.id);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Organization settings updated.',
    data: settings
  }));
});
