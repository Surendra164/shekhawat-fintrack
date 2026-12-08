import { apiClient, requestData } from './apiClient.js';

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxImageBytes = 5 * 1024 * 1024;

function validateBillImage(file) {
  if (!file) return;
  if (!allowedImageTypes.has(file.type)) throw new Error('Bill image must be a JPEG, PNG, or WebP file.');
  if (file.size > maxImageBytes) throw new Error('Bill image must be 5 MB or smaller.');
}

function toMultipart(fields, file) {
  validateBillImage(file);
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null) body.append(key, String(value));
  });
  if (file) body.append('billImage', file);
  return body;
}

export const createExpense = (expense, billImage) => requestData(apiClient.post(
  '/expenses', billImage ? toMultipart(expense, billImage) : expense
));
export const getExpenses = (params = {}) => requestData(apiClient.get('/expenses', { params }));
export const getExpenseById = (id) => requestData(apiClient.get(`/expenses/${encodeURIComponent(id)}`));
export const updateExpense = (id, changes, options = {}) => {
  const { billImage, ...fields } = changes;
  const body = billImage || options.multipart ? toMultipart(fields, billImage) : fields;
  return requestData(apiClient.patch(`/expenses/${encodeURIComponent(id)}`, body));
};
export const deleteExpense = (id) => requestData(apiClient.delete(`/expenses/${encodeURIComponent(id)}`));
