import test from 'node:test';
import assert from 'node:assert/strict';
import { aiExpenseEstimateBodySchema } from '../src/validators/aiExpenseEstimateValidator.js';

const validTrip = {
  originCity: 'Jaipur',
  destinationCity: 'Mumbai',
  startDate: '2027-03-10',
  endDate: '2027-03-12',
  travellers: 2,
  hotelCategory: 'Standard',
  travelMode: 'Train',
  currency: 'INR'
};

test('AI estimate input accepts supported trip data and normalizes currency', () => {
  const result = aiExpenseEstimateBodySchema.parse({ ...validTrip, currency: ' inr ' });
  assert.equal(result.currency, 'INR');
});

test('AI estimate input rejects invalid dates, ranges, enums, currencies, and extra fields', () => {
  for (const input of [
    { ...validTrip, startDate: '2027-02-30' },
    { ...validTrip, endDate: validTrip.startDate },
    { ...validTrip, travellers: 21 },
    { ...validTrip, hotelCategory: 'Penthouse' },
    { ...validTrip, travelMode: 'Helicopter' },
    { ...validTrip, currency: 'ZZZ' },
    { ...validTrip, employeeEmail: 'private@example.com' }
  ]) assert.equal(aiExpenseEstimateBodySchema.safeParse(input).success, false);
});

test('AI estimate input bounds city names and trip duration', () => {
  assert.equal(aiExpenseEstimateBodySchema.safeParse({ ...validTrip, originCity: 'X'.repeat(81) }).success, false);
  assert.equal(aiExpenseEstimateBodySchema.safeParse({ ...validTrip, endDate: '2027-07-01' }).success, false);
});
