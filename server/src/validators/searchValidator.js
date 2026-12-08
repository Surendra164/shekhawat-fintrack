import { z } from 'zod';

const searchTypes = ['employees', 'expenses', 'reports'];

const typesQuery = z.preprocess((value) => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.split(',').map((type) => type.trim());
}, z.array(z.enum(searchTypes)).min(1).max(searchTypes.length).optional())
  .refine((types) => !types || new Set(types).size === types.length, 'Search types cannot contain duplicates.');

const positiveLimit = z.preprocess((value) => {
  if (value === undefined) return 5;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}, z.number().int().positive().max(10));

export const globalSearchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Search query must contain at least 2 characters.')
    .max(100, 'Search query must be 100 characters or fewer.'),
  types: typesQuery,
  limit: positiveLimit
}).strict();
