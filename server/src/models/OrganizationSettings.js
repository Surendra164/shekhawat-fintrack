import mongoose from 'mongoose';
import { MAX_EXPENSE_AMOUNT } from '../constants/expense.js';
import { ROLES } from '../constants/roles.js';

const companyDetailsSchema = new mongoose.Schema({
  companyName: { type: String, trim: true, maxlength: 160, default: '' },
  contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
  contactPhone: { type: String, trim: true, maxlength: 30, default: null }
}, { _id: false, strict: 'throw' });

const expenseSubmissionSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: true, required: true },
  maxAmount: { type: Number, min: 0.01, max: MAX_EXPENSE_AMOUNT, default: MAX_EXPENSE_AMOUNT, required: true }
}, { _id: false, strict: 'throw' });

const receiptRequirementsSchema = new mongoose.Schema({
  requiredForAll: { type: Boolean, default: false, required: true },
  requiredAboveAmount: { type: Number, min: 0.01, max: MAX_EXPENSE_AMOUNT, default: null }
}, { _id: false, strict: 'throw' });

const financialYearSchema = new mongoose.Schema({
  startMonth: { type: Number, min: 1, max: 12, default: 4, required: true }
}, { _id: false, strict: 'throw' });

const organizationSettingsSchema = new mongoose.Schema({
  _id: { type: String, enum: ['organization'], default: 'organization' },
  companyDetails: { type: companyDetailsSchema, default: () => ({}) },
  expenseSubmission: { type: expenseSubmissionSchema, default: () => ({}) },
  receiptRequirements: { type: receiptRequirementsSchema, default: () => ({}) },
  financialYear: { type: financialYearSchema, default: () => ({}) },
  revision: { type: Number, min: 1, default: 1, required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true, versionKey: false, strict: 'throw' });

organizationSettingsSchema.pre('validate', function validateReceiptThreshold(next) {
  const threshold = this.receiptRequirements?.requiredAboveAmount;
  const maxAmount = this.expenseSubmission?.maxAmount ?? MAX_EXPENSE_AMOUNT;
  if (threshold !== null && threshold !== undefined && threshold > maxAmount) {
    this.invalidate('receiptRequirements.requiredAboveAmount', 'Receipt threshold cannot exceed the maximum permitted expense amount.');
  }
  next();
});

const OrganizationSettings = mongoose.models.OrganizationSettings
  || mongoose.model('OrganizationSettings', organizationSettingsSchema);

export default OrganizationSettings;
