import mongoose from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AMOUNT,
  PAYMENT_METHODS
} from '../constants/expense.js';

const billImageMetadataSchema = new mongoose.Schema({
  format: { type: String, trim: true, maxlength: 32 },
  width: { type: Number, min: 0, validate: Number.isInteger },
  height: { type: Number, min: 0, validate: Number.isInteger },
  bytes: { type: Number, min: 0, validate: Number.isInteger }
}, { _id: false });

const billImageSchema = new mongoose.Schema({
  publicId: { type: String, required: true, trim: true, maxlength: 255 },
  secureUrl: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2048,
    validate: {
      validator(value) {
        try {
          return new URL(value).protocol === 'https:';
        } catch {
          return false;
        }
      },
      message: 'Bill image URL must be a valid HTTPS URL.'
    }
  },
  metadata: { type: billImageMetadataSchema, default: undefined }
}, { _id: false });

const expenseSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  category: { type: String, enum: Object.values(EXPENSE_CATEGORIES), required: true },
  amount: {
    type: Number,
    required: true,
    min: [0, 'Amount must be greater than zero.'],
    max: [MAX_EXPENSE_AMOUNT, `Amount cannot exceed ${MAX_EXPENSE_AMOUNT}.`],
    validate: { validator: (value) => value > 0, message: 'Amount must be greater than zero.' }
  },
  expenseDate: {
    type: Date,
    required: true,
    validate: {
      validator: (value) => value <= new Date(),
      message: 'Expense date cannot be in the future.'
    }
  },
  description: { type: String, trim: true, maxlength: 1000 },
  vendor: { type: String, trim: true, maxlength: 160 },
  paymentMethod: { type: String, enum: Object.values(PAYMENT_METHODS), required: true },
  receiptNumber: { type: String, trim: true, maxlength: 120, default: null },
  billImage: { type: billImageSchema, default: undefined },
  status: { type: String, enum: Object.values(EXPENSE_STATUSES), default: EXPENSE_STATUSES.PENDING, required: true },
  managerComment: { type: String, trim: true, maxlength: 1000 },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date }
}, { timestamps: true, versionKey: false });

expenseSchema.index({ user: 1, expenseDate: -1 }, { name: 'expense_user_date' });
expenseSchema.index({ status: 1, expenseDate: -1 }, { name: 'expense_status_date' });
expenseSchema.index({ category: 1, expenseDate: -1 }, { name: 'expense_category_date' });
expenseSchema.index({ reviewedBy: 1 }, { sparse: true, name: 'expense_reviewed_by' });

const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
export default Expense;
