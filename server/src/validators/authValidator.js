import { z } from 'zod';

const passwordSchema = z.string()
  .min(12, 'Password must contain at least 12 characters.')
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes.');

const employeeFields = {
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: passwordSchema,
  employeeId: z.string().trim().min(1).max(50).optional(),
  department: z.string().trim().min(1).max(100),
  designation: z.string().trim().min(1).max(100),
  phoneNumber: z.string().trim().max(30).nullable().optional()
};

export const bootstrapAdminSchema = z.object(employeeFields).strict();

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes.')
}).strict();

export { employeeFields, passwordSchema };
