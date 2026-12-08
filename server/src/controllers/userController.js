import {
  createEmployee,
  getEmployeeById,
  listEmployees,
  softDeleteEmployee,
  updateEmployeeProfile,
  updateEmployeeStatus
} from '../services/userService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createUserController = asyncHandler(async (req, res) => {
  const employee = await createEmployee(req.validated.body);
  return res.status(201).json(apiResponse({ success: true, message: 'Employee created.', data: { employee } }));
});

export const listUsersController = asyncHandler(async (req, res) => {
  const data = await listEmployees(req.validated.query);
  return res.status(200).json(apiResponse({ success: true, message: 'Employees retrieved.', data }));
});

export const getUserController = asyncHandler(async (req, res) => {
  const employee = await getEmployeeById(req.validated.params.id);
  return res.status(200).json(apiResponse({ success: true, message: 'Employee retrieved.', data: { employee } }));
});

export const updateUserController = asyncHandler(async (req, res) => {
  const employee = await updateEmployeeProfile(req.validated.params.id, req.validated.body);
  return res.status(200).json(apiResponse({ success: true, message: 'Employee profile updated.', data: { employee } }));
});

export const updateUserStatusController = asyncHandler(async (req, res) => {
  const employee = await updateEmployeeStatus(req.validated.params.id, req.validated.body.status, req.user.id);
  return res.status(200).json(apiResponse({ success: true, message: 'Employee status updated.', data: { employee } }));
});

export const deleteUserController = asyncHandler(async (req, res) => {
  const employee = await softDeleteEmployee(req.validated.params.id, req.user.id);
  return res.status(200).json(apiResponse({ success: true, message: 'Employee account deactivated and retained.', data: { employee } }));
});
