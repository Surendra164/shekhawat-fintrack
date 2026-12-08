import { apiClient, requestData } from './apiClient.js';

export const getExpenseReports = (params = {}) => requestData(apiClient.get('/reports/expenses', { params }));
export const getEmployeeReports = (params = {}) => requestData(apiClient.get('/reports/employees', { params }));
export const getDepartmentReports = (params = {}) => requestData(apiClient.get('/reports/departments', { params }));
export const getMonthlyReports = (params = {}) => requestData(apiClient.get('/reports/monthly', { params }));
export const getYearlyReports = (params = {}) => requestData(apiClient.get('/reports/yearly', { params }));
export const getFinancialSummary = (params = {}) => requestData(apiClient.get('/reports/financial-summary', { params }));

function filenameFromDisposition(header, fallback) {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded.replace(/^"|"$/g, '')); } catch { /* use standard filename */ }
  }
  return header?.match(/filename="?([^";]+)"?/i)?.[1] || fallback;
}

async function download(url, params, fallbackName) {
  const response = await apiClient.get(url, { params, responseType: 'blob' });
  const blob = response.data;
  if (!(blob instanceof Blob)) throw new Error('The export response was not a downloadable file.');
  const name = filenameFromDisposition(response.headers['content-disposition'], fallbackName);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = objectUrl;
    link.download = name;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
  return { filename: name, blob };
}

export const downloadExpenseCsv = (params = {}) => download('/reports/expenses/export/csv', params, 'expense-report.csv');
export const downloadExpenseExcel = (params = {}) => download('/reports/expenses/export/excel', params, 'expense-report.xlsx');
