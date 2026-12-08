import { estimateExpenseBudget } from '../services/aiExpenseEstimateService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createExpenseEstimateController = asyncHandler(async (req, res) => {
  const estimate = await estimateExpenseBudget(req.validated.body, {
    scope: { role: req.user.role, userId: req.user.id }
  });
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Approximate travel expense estimate generated.',
    data: estimate
  }));
});
