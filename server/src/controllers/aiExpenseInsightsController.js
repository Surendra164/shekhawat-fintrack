import { getExpenseInsights } from '../services/aiExpenseInsightsService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getOrganizationSettings } from '../services/organizationSettingsService.js';
import { logDevelopmentErrorDiagnostic } from '../utils/developmentErrorDiagnostic.js';

export const getExpenseInsightsController = asyncHandler(async (req, res) => {
  try {
    const settings = await getOrganizationSettings();
    const result = await getExpenseInsights(req.user, req.validated.query.period, {
      financialYearStartMonth: settings.financialYear.startMonth
    });
    return res.status(200).json(apiResponse({
      success: true,
      message: 'Expense insights generated.',
      data: result
    }));
  } catch (error) {
    logDevelopmentErrorDiagnostic('AI expense insights request failed', error);
    throw error;
  }
});
