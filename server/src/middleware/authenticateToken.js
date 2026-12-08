import User from '../models/User.js';
import { env } from '../config/env.js';
import { ACCOUNT_STATUSES } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { httpError } from '../utils/httpError.js';
import { verifyAccessToken } from '../utils/verifyAccessToken.js';

export const authenticateToken = asyncHandler(async (req, _res, next) => {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw httpError(401, 'Authentication is required.');
  if (!env.jwtSecret) throw httpError(500, 'Authentication is not configured.');

  const payload = verifyAccessToken(match[1], env.jwtSecret);
  if (!payload) {
    throw httpError(401, 'Invalid or expired authentication token.');
  }

  const user = await User.findOne({ _id: payload.sub, deletedAt: { $exists: false } })
    .select('+tokenVersion')
    .lean();

  if (!user || user.status !== ACCOUNT_STATUSES.ACTIVE || user.tokenVersion !== payload.tokenVersion) {
    throw httpError(401, 'Invalid or expired authentication token.');
  }

  req.user = {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    employeeId: user.employeeId,
    department: user.department,
    designation: user.designation,
    phoneNumber: user.phoneNumber,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
  return next();
});
