import mongoose from 'mongoose';
import { NOTIFICATION_TYPES } from '../constants/notification.js';

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: Object.values(NOTIFICATION_TYPES), required: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  message: { type: String, required: true, trim: true, minlength: 1, maxlength: 280 },
  relatedExpense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', required: true },
  readAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false, strict: 'throw' });

notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 }, { name: 'notification_recipient_read_created' });
notificationSchema.index({ recipient: 1, createdAt: -1 }, { name: 'notification_recipient_created' });
notificationSchema.index(
  { recipient: 1, type: 1, relatedExpense: 1 },
  { unique: true, name: 'notification_unique_expense_event' }
);

const Notification = mongoose.models.Notification
  || mongoose.model('Notification', notificationSchema);

export default Notification;
