import { z } from 'zod';
import { parseUtcDateOnly } from '../utils/dateOnly.js';

const citySchema = z.string()
  .trim()
  .min(2, 'City must contain at least 2 characters.')
  .max(80, 'City must be 80 characters or fewer.');

const dateSchema = z.string()
  .trim()
  .refine((value) => parseUtcDateOnly(value) !== null, 'Date must be a valid calendar date in YYYY-MM-DD format.');

const recognizedCurrencies = new Set(Intl.supportedValuesOf('currency'));
const currencySchema = z.string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Currency must be a three-letter ISO currency code.')
  .refine((code) => {
    return recognizedCurrencies.has(code) || code === 'XXX';
  }, 'Currency code is not recognized.');

export const aiExpenseEstimateBodySchema = z.object({
  originCity: citySchema,
  destinationCity: citySchema,
  startDate: dateSchema,
  endDate: dateSchema,
  travellers: z.number().int().min(1).max(20),
  hotelCategory: z.enum(['Budget', 'Standard', 'Premium', 'Luxury']),
  travelMode: z.enum(['Train', 'Bus', 'Flight', 'Car', 'Other']),
  currency: currencySchema
}).strict().superRefine((trip, context) => {
  const start = parseUtcDateOnly(trip.startDate);
  const end = parseUtcDateOnly(trip.endDate);
  if (!start || !end) return;

  const nights = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  if (nights < 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date must be after start date.' });
  } else if (nights > 90) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'Trips cannot exceed 90 nights.' });
  }
  if (trip.originCity.localeCompare(trip.destinationCity, undefined, { sensitivity: 'accent' }) === 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['destinationCity'], message: 'Destination must differ from origin.' });
  }
});
