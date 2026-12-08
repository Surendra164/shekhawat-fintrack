import { generateManagerSummary } from '../services/aiManagerSummaryService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getOrganizationSettings } from '../services/organizationSettingsService.js';

export const createManagerSummaryController = asyncHandler(async (req, res) => {
  const settings = await getOrganizationSettings();
  const summary = await generateManagerSummary(req.user, req.validated.body.period, {
    financialYearStartMonth: settings.financialYear.startMonth
  });
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Manager summary generated.',
    data: summary
  }));
});
