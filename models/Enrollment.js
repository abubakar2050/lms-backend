import mongoose from 'mongoose';

const enrollmentSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Student reference is required']
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: [true, 'Course reference is required']
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  requestedAt: {
    type: Date,
    default: Date.now
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  rejectionReason: {
    type: String,
    default: null
  },
  message: {
    type: String,
    maxlength: [500, 'Message cannot be more than 500 characters'],
    default: ''
  }
}, {
  timestamps: true
});

// Index to prevent duplicate enrollment requests
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });

// Virtual for enrollment duration
enrollmentSchema.virtual('duration').get(function() {
  if (this.reviewedAt) {
    return this.reviewedAt - this.requestedAt;
  }
  return Date.now() - this.requestedAt;
});

// Ensure virtuals are included in JSON
enrollmentSchema.set('toJSON', { virtuals: true });
enrollmentSchema.set('toObject', { virtuals: true });

export default mongoose.model('Enrollment', enrollmentSchema);
