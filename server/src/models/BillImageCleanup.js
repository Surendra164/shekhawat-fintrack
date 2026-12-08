import mongoose from 'mongoose';

const billImageCleanupSchema = new mongoose.Schema({
  publicId: { type: String, required: true, unique: true, maxlength: 255 },
  reason: { type: String, enum: ['REPLACED', 'REMOVED', 'EXPENSE_DELETED', 'UPLOAD_ROLLBACK'], required: true },
  expenseId: { type: mongoose.Schema.Types.ObjectId, default: null },
  attempts: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['STAGED', 'PENDING'], default: 'STAGED', required: true }
}, { timestamps: true });

billImageCleanupSchema.index({ createdAt: 1 }, { name: 'bill_image_cleanup_created_at' });

const BillImageCleanup = mongoose.models.BillImageCleanup
  || mongoose.model('BillImageCleanup', billImageCleanupSchema);
export default BillImageCleanup;
