import {
  getDepartmentExpenseReport,
  getEmployeeExpenseReport,
  getExpenseReport,
  getFinancialSummaryReport,
  getMonthlyExpenseReport,
  getYearlyExpenseReport
} from '../services/expenseReportService.js';
import { exportExpenseReportCsv, exportExpenseReportExcel } from '../services/expenseReportExportService.js';
import { apiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getExpenseReportController = asyncHandler(async (req, res) => {
  const data = await getExpenseReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Expense report retrieved.',
    data
  }));
});

export const getEmployeeExpenseReportController = asyncHandler(async (req, res) => {
  const data = await getEmployeeExpenseReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Employee-wise report retrieved.',
    data
  }));
});

export const getDepartmentExpenseReportController = asyncHandler(async (req, res) => {
  const data = await getDepartmentExpenseReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Department-wise report retrieved.',
    data
  }));
});

export const getMonthlyExpenseReportController = asyncHandler(async (req, res) => {
  const data = await getMonthlyExpenseReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Monthly expense report retrieved.',
    data
  }));
});

export const getYearlyExpenseReportController = asyncHandler(async (req, res) => {
  const data = await getYearlyExpenseReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Yearly expense report retrieved.',
    data
  }));
});

export const getFinancialSummaryReportController = asyncHandler(async (req, res) => {
  const data = await getFinancialSummaryReport(req.validated.query);
  return res.status(200).json(apiResponse({
    success: true,
    message: 'Financial summary retrieved.',
    data
  }));
});

async function sendExpenseExport(req, res, exporter) {
  const file = await exporter(req.validated.query);
  res.set({
    'Content-Type': file.contentType,
    'Content-Disposition': `attachment; filename="${file.filename}"`,
    'Content-Length': file.body.length
  });
  return res.status(200).send(file.body);
}

export const exportExpenseReportCsvController = asyncHandler(async (req, res) =>
  sendExpenseExport(req, res, exportExpenseReportCsv)
);

export const exportExpenseReportExcelController = asyncHandler(async (req, res) =>
  sendExpenseExport(req, res, exportExpenseReportExcel)
);
