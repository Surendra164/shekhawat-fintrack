import mongoose from 'mongoose';
import { z } from 'zod';
import { ACCOUNT_STATUSES, ROLES } from '../constants/roles.js';
import { employeeFields } from './authValidator.js';

export const createUserSchema = z.object({
  ...employeeFields,
  role: z.enum([ROLES.MANAGER, ROLES.USER])
}).strict();

export const userIdParamsSchema = z.object({
  id: z.string().refine((id) => mongoose.isValidObjectId(id), 'A valid employee ID is required.')
}).strict();

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  designation: z.string().trim().min(1).max(100).optional(),
  phoneNumber: z.string().trim().max(30).nullable().optional()
}).strict().refine((profile) => Object.keys(profile).length > 0, 'At least one profile field is required.');

export const updateUserStatusSchema = z.object({
  status: z.enum([ACCOUNT_STATUSES.ACTIVE, ACCOUNT_STATUSES.INACTIVE])
}).strict();

const optionalFilter = z.string().trim().max(100).optional();
export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  name: optionalFilter,
  email: optionalFilter,
  department: optionalFilter,
  role: z.enum(Object.values(ROLES)).optional(),
  search: z.string().trim().max(100).optional()
}).strict();
