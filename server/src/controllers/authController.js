import { bootstrapAdmin, login } from '../services/authService.js';
import { env } from '../config/env.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const bootstrapAdminController = asyncHandler(async (req, res) => {
  const suppliedSecret = req.get('ADMIN_SETUP_SECRET');
  console.info('[auth/bootstrap-admin] setup header present=%s; setup secret configured=%s',
    Boolean(suppliedSecret), Boolean(env.adminSetupSecret));
  const user = await bootstrapAdmin(req.validated.body, suppliedSecret);
  return res.status(201).json(apiResponse({ success: true, message: 'Admin account initialized.', data: { user } }));
});

export const loginController = asyncHandler(async (req, res) => {
  const data = await login(req.validated.body);
  return res.status(200).json(apiResponse({ success: true, message: 'Login successful.', data }));
});

export function currentUserController(req, res) {
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Authenticated employee profile.',
    data: { user: req.user }
  }));
}
