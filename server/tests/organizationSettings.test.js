import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import OrganizationSettings from '../src/models/OrganizationSettings.js';
import { authorizeRoles } from '../src/middleware/authorizeRoles.js';
import { authenticateToken } from '../src/middleware/authenticateToken.js';
import { ROLES } from '../src/constants/roles.js';
import {
  DEFAULT_ORGANIZATION_SETTINGS,
  getOrganizationSettings,
  updateOrganizationSettings,
  toSafeOrganizationSettings
} from '../src/services/organizationSettingsService.js';
import { organizationSettingsPatchSchema } from '../src/validators/organizationSettingsValidator.js';

const originalMethods = {
  findById: OrganizationSettings.findById,
  findOneAndUpdate: OrganizationSettings.findOneAndUpdate,
  create: OrganizationSettings.create
};

afterEach(() => Object.assign(OrganizationSettings, originalMethods));

const actorId = new mongoose.Types.ObjectId();

test('settings model has singleton defaults and April financial year', async () => {
  const settings = new OrganizationSettings();
  assert.equal(settings._id, 'organization');
  assert.equal(settings.expenseSubmission.enabled, true);
  assert.equal(settings.expenseSubmission.maxAmount, 10_000_000);
  assert.equal(settings.receiptRequirements.requiredForAll, false);
  assert.equal(settings.receiptRequirements.requiredAboveAmount, null);
  assert.equal(settings.financialYear.startMonth, 4);
  assert.equal(settings.revision, 1);
  await settings.validate();
});

test('settings model rejects a singleton identifier other than the fixed organization key', async () => {
  const settings = new OrganizationSettings({ _id: 'another-company' });
  await assert.rejects(settings.validate(), (error) => error.errors._id?.name === 'ValidatorError');
});

test('PATCH validator accepts supported partial settings and normalizes contact email', () => {
  const parsed = organizationSettingsPatchSchema.parse({
    companyDetails: { contactEmail: ' FINANCE@EXAMPLE.COM ' },
    financialYear: { startMonth: 4 }
  });
  assert.equal(parsed.companyDetails.contactEmail, 'finance@example.com');
  assert.equal(parsed.financialYear.startMonth, 4);
});

test('PATCH validator rejects protected/unknown fields, empty objects, invalid ranges, and unsupported role data', () => {
  for (const value of [
    {},
    { companyDetails: {} },
    { revision: 9 },
    { companyDetails: { companyName: 'x' } },
    { companyDetails: { contactEmail: 'not-an-email' } },
    { companyDetails: { contactPhone: 'abc' } },
    { expenseSubmission: { maxAmount: 10_000_001 } },
    { receiptRequirements: { requiredAboveAmount: 0 } },
    { financialYear: { startMonth: 13 } },
    { approvalTiers: [{ upToAmount: null, approverRole: 'ADMIN' }] }
  ]) assert.equal(organizationSettingsPatchSchema.safeParse(value).success, false);
});

test('GET returns defaults without creating a database record when singleton is absent', async () => {
  OrganizationSettings.findById = () => ({
    populate() { return this; },
    lean: async () => null
  });
  const result = await getOrganizationSettings();
  assert.deepEqual(result.companyDetails, DEFAULT_ORGANIZATION_SETTINGS.companyDetails);
  assert.deepEqual(result.expenseSubmission, DEFAULT_ORGANIZATION_SETTINGS.expenseSubmission);
  assert.equal(result.financialYear.startMonth, 4);
  assert.equal(result.createdAt, null);
});

test('safe settings projection excludes arbitrary protected properties', () => {
  const safe = toSafeOrganizationSettings({
    ...DEFAULT_ORGANIZATION_SETTINGS,
    jwtSecret: 'must-not-escape',
    mongoUri: 'must-not-escape',
    updatedBy: actorId
  });
  assert.equal('jwtSecret' in safe, false);
  assert.equal('mongoUri' in safe, false);
  assert.deepEqual(safe.updatedBy, { id: actorId.toString(), fullName: null });
});

test('PATCH creates the singleton with defaults merged with requested fields and trusted actor', async () => {
  OrganizationSettings.findById = () => ({ lean: async () => null });
  let created;
  OrganizationSettings.create = async (value) => {
    created = value;
    return { ...value, createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z') };
  };
  const result = await updateOrganizationSettings({
    companyDetails: { companyName: 'Example Corporation' },
    expenseSubmission: { maxAmount: 2500 }
  }, actorId.toString());
  assert.equal(created._id, 'organization');
  assert.equal(created.companyDetails.companyName, 'Example Corporation');
  assert.equal(created.expenseSubmission.maxAmount, 2500);
  assert.equal(created.expenseSubmission.enabled, true);
  assert.equal(created.updatedBy, actorId.toString());
  assert.equal(result.financialYear.startMonth, 4);
  assert.equal(result.revision, 1);
});

test('PATCH updates only supplied fields, increments revision, and uses optimistic concurrency', async () => {
  const current = {
    _id: 'organization',
    ...DEFAULT_ORGANIZATION_SETTINGS,
    revision: 3,
    createdAt: new Date('2026-01-01T00:00:00Z')
  };
  OrganizationSettings.findById = () => ({ lean: async () => current });
  let call;
  OrganizationSettings.findOneAndUpdate = (filter, update, options) => {
    call = { filter, update, options };
    return {
      populate() { return this; },
      lean: async () => ({ ...current, companyDetails: { ...current.companyDetails, companyName: 'Updated Company' }, revision: 4, updatedBy: { _id: actorId, fullName: 'Test Admin' } })
    };
  };
  const result = await updateOrganizationSettings({ companyDetails: { companyName: 'Updated Company' } }, actorId.toString());
  assert.deepEqual(call.filter, { _id: 'organization', revision: 3 });
  assert.deepEqual(call.update.$set, {
    'companyDetails.companyName': 'Updated Company',
    revision: 4,
    updatedBy: actorId.toString()
  });
  assert.deepEqual(call.options, { new: true, runValidators: true });
  assert.equal(result.updatedBy.fullName, 'Test Admin');
});

test('settings routes require authentication and Admin authorization', async () => {
  const source = await readFile(new URL('../src/routes/organizationSettingsRoutes.js', import.meta.url), 'utf8');
  assert.match(source, /router\.use\(authenticateToken, authorizeRoles\(ROLES\.ADMIN\)\)/);
  assert.match(source, /router\.get\('\/'/);
  assert.match(source, /router\.patch\('\/'/);

  const authorize = authorizeRoles(ROLES.ADMIN);
  let passed = false;
  authorize({ user: { role: ROLES.ADMIN } }, null, (error) => { assert.equal(error, undefined); passed = true; });
  assert.equal(passed, true);
  for (const role of [ROLES.MANAGER, ROLES.USER]) {
    let denied;
    authorize({ user: { role } }, null, (error) => { denied = error; });
    assert.equal(denied.statusCode, 403);
  }
  let authenticationError;
  await authenticateToken({ get: () => undefined }, null, (error) => { authenticationError = error; });
  assert.equal(authenticationError.statusCode, 401);
});
