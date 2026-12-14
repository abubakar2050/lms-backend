import express from 'express';
import PromoCode from '../models/PromoCode.js';

const router = express.Router();

// @desc    Validate promo code
// @route   POST /api/promo-codes/validate
// @access  Public
router.post('/validate', async (req, res) => {
  try {
    const { code, purchaseAmount = 0 } = req.body;

    if (!code) {
      return res.status(400).json({
        success: false,
        message: 'Promo code is required'
      });
    }

    const promoCode = await PromoCode.findOne({ code: code.toUpperCase() });

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        message: 'Invalid promo code'
      });
    }

    // Validate promo code
    const validation = promoCode.isValid(purchaseAmount);
    
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: validation.message
      });
    }

    // Calculate discount for preview
    const discountInfo = promoCode.calculateDiscount(purchaseAmount);

    res.json({
      success: true,
      data: {
        code: promoCode.code,
        description: promoCode.description,
        discountType: promoCode.discountType,
        discountValue: promoCode.discountValue,
        originalAmount: discountInfo.originalAmount,
        discount: discountInfo.discount,
        finalAmount: discountInfo.finalAmount
      }
    });
  } catch (error) {
    console.error('Validate promo code error:', error);
    res.status(500).json({
      success: false,
      message: 'Error validating promo code'
    });
  }
});

// @desc    Get all promo codes (admin)
// @route   GET /api/promo-codes
// @access  Public (should be admin only)
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    let filter = {};

    if (status === 'active') {
      const now = new Date();
      filter = {
        isActive: true,
        validFrom: { $lte: now },
        validUntil: { $gte: now }
      };
    } else if (status === 'expired') {
      filter = {
        $or: [
          { isActive: false },
          { validUntil: { $lt: new Date() } }
        ]
      };
    }

    const promoCodes = await PromoCode.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await PromoCode.countDocuments(filter);

    res.json({
      success: true,
      data: promoCodes,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });
  } catch (error) {
    console.error('Get promo codes error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching promo codes'
    });
  }
});

// @desc    Get single promo code
// @route   GET /api/promo-codes/:id
// @access  Public (should be admin only)
router.get('/:id', async (req, res) => {
  try {
    const promoCode = await PromoCode.findById(req.params.id);

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found'
      });
    }

    res.json({
      success: true,
      data: promoCode
    });
  } catch (error) {
    console.error('Get promo code error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching promo code'
    });
  }
});

// @desc    Create promo code
// @route   POST /api/promo-codes
// @access  Public (should be admin only)
router.post('/', async (req, res) => {
  try {
    const {
      code,
      description,
      discountType,
      discountValue,
      minPurchaseAmount = 0,
      maxDiscountAmount,
      usageLimit,
      validFrom,
      validUntil,
      isActive = true,
      applicableTo = 'all'
    } = req.body;

    // Validate required fields
    if (!code || !discountType || !discountValue || !validFrom || !validUntil) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields'
      });
    }

    // Check if code already exists
    const existingCode = await PromoCode.findOne({ code: code.toUpperCase() });
    if (existingCode) {
      return res.status(400).json({
        success: false,
        message: 'Promo code already exists'
      });
    }

    const promoCode = await PromoCode.create({
      code: code.toUpperCase(),
      description,
      discountType,
      discountValue,
      minPurchaseAmount,
      maxDiscountAmount,
      usageLimit,
      validFrom: new Date(validFrom),
      validUntil: new Date(validUntil),
      isActive,
      applicableTo
    });

    res.status(201).json({
      success: true,
      message: 'Promo code created successfully',
      data: promoCode
    });
  } catch (error) {
    console.error('Create promo code error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error creating promo code'
    });
  }
});

// @desc    Update promo code
// @route   PUT /api/promo-codes/:id
// @access  Public (should be admin only)
router.put('/:id', async (req, res) => {
  try {
    const promoCode = await PromoCode.findById(req.params.id);

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found'
      });
    }

    const updateData = { ...req.body };
    
    // Handle date fields
    if (updateData.validFrom) {
      updateData.validFrom = new Date(updateData.validFrom);
    }
    if (updateData.validUntil) {
      updateData.validUntil = new Date(updateData.validUntil);
    }
    
    // Handle code uppercase
    if (updateData.code) {
      updateData.code = updateData.code.toUpperCase();
    }

    const updatedPromoCode = await PromoCode.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Promo code updated successfully',
      data: updatedPromoCode
    });
  } catch (error) {
    console.error('Update promo code error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error updating promo code'
    });
  }
});

// @desc    Delete promo code
// @route   DELETE /api/promo-codes/:id
// @access  Public (should be admin only)
router.delete('/:id', async (req, res) => {
  try {
    const promoCode = await PromoCode.findById(req.params.id);

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found'
      });
    }

    await PromoCode.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Promo code deleted successfully'
    });
  } catch (error) {
    console.error('Delete promo code error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting promo code'
    });
  }
});

export default router;



