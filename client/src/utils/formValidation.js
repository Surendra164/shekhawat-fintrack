export function validateRequired(value, label = 'This field') {
  return String(value ?? '').trim() ? '' : `${label} is required.`;
}

export function validateEmail(value) {
  const email = String(value ?? '').trim();
  if (!email) return 'Email is required.';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Enter a valid email address.';
}

export function validatePositiveAmount(value) {
  if (value === '' || value === null || value === undefined) return 'Amount is required.';
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? '' : 'Enter an amount greater than zero.';
}

export function validateCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Enter a valid date.';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? ''
    : 'Enter a valid calendar date.';
}

export function validateReceiptFile(file, { maxBytes = 5 * 1024 * 1024, allowedTypes = ['image/jpeg', 'image/png', 'image/webp'] } = {}) {
  if (!file) return '';
  if (!allowedTypes.includes(file.type)) return 'Choose a JPG, PNG, or WebP image.';
  if (file.size > maxBytes) {
    const maxMegabytes = maxBytes / (1024 * 1024);
    const readableSize = Number.isInteger(maxMegabytes) ? maxMegabytes : Number(maxMegabytes.toFixed(1));
    return `File must be ${readableSize} MB or smaller.`;
  }
  return '';
}
