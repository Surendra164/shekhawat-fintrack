import { globalSearch } from '../services/searchService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const globalSearchController = asyncHandler(async (req, res) => {
  const data = await globalSearch(req.user, req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Search results retrieved.',
    data
  }));
});
