import mongoose from 'mongoose';
import { z } from 'zod';

const positiveIntegerQuery = (defaultValue, maximum) => z.preprocess((value) => {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}, z.number().int().positive().max(maximum));

const booleanQuery = z.preprocess((value) => {
  if (value === undefined) return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}, z.boolean());

export const listNotificationsQuerySchema = z.object({
  page: positiveIntegerQuery(1, 1_000_000),
  limit: positiveIntegerQuery(20, 100),
  unreadOnly: booleanQuery
}).strict();

export const notificationIdParamsSchema = z.object({
  id: z.string().refine((id) => mongoose.isValidObjectId(id), 'A valid notification ID is required.')
}).strict();

export const emptyNotificationBodySchema = z.object({}).strict().optional().default({});
