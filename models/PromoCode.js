import mongoose from 'mongoose';

const promoCodeSchema = new mongoose.Schema({
  code: {
    type: String,
    required: [true, 'Promo code is required'],
    unique: true,
    uppercase: true,
    trim: true
  },
  description: {
    type: String,
    default: ''
  },
  discountType: {
    type: String,
    enum: ['percentage', 'fixed'],
    required: [true, 'Discount type is required']
  },
  discountValue: {
    type: Number,
    required: [true, 'Discount value is required'],
    min: [0, 'Discount value cannot be negative'],
    validate: {
      validator: function(value) {
        if (this.discountType === 'percentage') {
          return value > 0 && value <= 100;
        }
        return value > 0;
      },
      message: 'Discount value is invalid for the selected type'
    }
  },
  minPurchaseAmount: {
    type: Number,
    default: 0,
    min: [0, 'Minimum purchase amount cannot be negative']
  },
  maxDiscountAmount: {
    type: Number,
    default: null,
    min: [0, 'Maximum discount amount cannot be negative']
  },
  usageLimit: {
    type: Number,
    default: null,
    min: [1, 'Usage limit must be at least 1']
  },
  usedCount: {
    type: Number,
    default: 0,
    min: [0, 'Used count cannot be negative']
  },
  validFrom: {
    type: Date,
    required: [true, 'Valid from date is required']
  },
  validUntil: {
    type: Date,
    required: [true, 'Valid until date is required'],
    validate: {
      validator: function(value) {
        return value > this.validFrom;
      },
      message: 'Valid until date must be after valid from date'
    }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  applicableTo: {
    type: String,
    enum: ['all', 'courses', 'live_sessions'],
    default: 'all'
  }
}, {
  timestamps: true
});

// Index for efficient queries
promoCodeSchema.index({ code: 1 });
promoCodeSchema.index({ isActive: 1 });
promoCodeSchema.index({ validFrom: 1, validUntil: 1 });

// Method to validate promo code
promoCodeSchema.methods.isValid = function(purchaseAmount = 0) {
  const now = new Date();
  
  // Check if code is active
  if (!this.isActive) {
    return { valid: false, message: 'Promo code is not active' };
  }
  
  // Check date validity
  if (now < this.validFrom) {
    return { valid: false, message: 'Promo code is not yet valid' };
  }
  
  if (now > this.validUntil) {
    return { valid: false, message: 'Promo code has expired' };
  }
  
  // Check usage limit
  if (this.usageLimit && this.usedCount >= this.usageLimit) {
    return { valid: false, message: 'Promo code usage limit exceeded' };
  }
  
  // Check minimum purchase amount
  if (purchaseAmount < this.minPurchaseAmount) {
    return { 
      valid: false, 
      message: `Minimum purchase amount of $${this.minPurchaseAmount} is required` 
    };
  }
  
  return { valid: true, message: 'Promo code is valid' };
};

// Method to calculate discount
promoCodeSchema.methods.calculateDiscount = function(originalAmount) {
  let discount = 0;
  
  if (this.discountType === 'percentage') {
    discount = (originalAmount * this.discountValue) / 100;
  } else {
    discount = this.discountValue;
  }
  
  // Apply maximum discount limit if set
  if (this.maxDiscountAmount && discount > this.maxDiscountAmount) {
    discount = this.maxDiscountAmount;
  }
  
  // Ensure discount doesn't exceed original amount
  if (discount > originalAmount) {
    discount = originalAmount;
  }
  
  const finalAmount = Math.max(0, originalAmount - discount);
  
  return {
    originalAmount,
    discount: Math.round(discount * 100) / 100,
    finalAmount: Math.round(finalAmount * 100) / 100
  };
};

// Method to increment usage count
promoCodeSchema.methods.incrementUsage = async function() {
  this.usedCount += 1;
  await this.save();
};

export default mongoose.model('PromoCode', promoCodeSchema);



