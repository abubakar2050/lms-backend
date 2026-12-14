import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Student reference is required']
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: function() {
      return !this.liveSession; // Course is required if liveSession is not provided
    }
  },
  liveSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LiveSession',
    required: function() {
      return !this.course; // LiveSession is required if course is not provided
    }
  },
  type: {
    type: String,
    enum: ['course', 'live_session'],
    default: 'course'
  },
  amount: {
    type: Number,
    required: [true, 'Payment amount is required'],
    min: [0, 'Amount cannot be negative']
  },
  originalAmount: {
    type: Number,
    default: null
  },
  discountAmount: {
    type: Number,
    default: 0,
    min: [0, 'Discount amount cannot be negative']
  },
  promoCode: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PromoCode',
    default: null
  },
  currency: {
    type: String,
    default: 'usd',
    enum: ['usd', 'eur', 'gbp']
  },
  stripePaymentIntentId: {
    type: String,
    required: [true, 'Stripe Payment Intent ID is required']
  },
  stripeSessionId: {
    type: String,
    default: null,
    sparse: true
  },
  status: {
    type: String,
    enum: ['pending', 'succeeded', 'failed', 'canceled'],
    default: 'pending'
  },
  paymentMethod: {
    type: String,
    default: 'card'
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  receiptUrl: {
    type: String,
    default: null
  },
  paidAt: {
    type: Date,
    default: null
  },
  failureReason: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Index for efficient queries
paymentSchema.index({ student: 1, course: 1 });
paymentSchema.index({ student: 1, liveSession: 1 });
paymentSchema.index({ stripePaymentIntentId: 1 });
paymentSchema.index({ stripeSessionId: 1 }, { sparse: true, unique: true });
paymentSchema.index({ status: 1 });
paymentSchema.index({ type: 1 });
paymentSchema.index({ createdAt: -1 });

// Virtual for payment duration
paymentSchema.virtual('duration').get(function() {
  if (this.paidAt) {
    return this.paidAt - this.createdAt;
  }
  return Date.now() - this.createdAt;
});

// Ensure virtuals are included in JSON
paymentSchema.set('toJSON', { virtuals: true });
paymentSchema.set('toObject', { virtuals: true });

export default mongoose.model('Payment', paymentSchema);





