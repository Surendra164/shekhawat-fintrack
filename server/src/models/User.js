import mongoose from 'mongoose';
import { ACCOUNT_STATUSES, ROLES, SINGLETON_ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  employeeId: { type: String, trim: true, maxlength: 50 },
  department: { type: String, required: true, trim: true, maxlength: 100 },
  designation: { type: String, required: true, trim: true, maxlength: 100 },
  phoneNumber: { type: String, trim: true, maxlength: 30 },
  role: { type: String, enum: Object.values(ROLES), required: true },
  status: { type: String, enum: Object.values(ACCOUNT_STATUSES), default: ACCOUNT_STATUSES.ACTIVE, required: true },
  tokenVersion: { type: Number, default: 0, min: 0, select: false },
  deletedAt: { type: Date, default: undefined, select: false }
}, { timestamps: true, versionKey: false });

userSchema.index({ email: 1 }, { unique: true, name: 'unique_user_email' });
userSchema.index({ employeeId: 1 }, { unique: true, sparse: true, name: 'unique_employee_id' });
userSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: {
      $or: SINGLETON_ROLES.map((role) => ({ role }))
    },
    name: 'unique_singleton_role'
  }
);
userSchema.index({ role: 1, status: 1, deletedAt: 1 }, { name: 'employee_role_status' });
userSchema.index({ fullName: 1 });
userSchema.index({ department: 1 });

const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
