import express from 'express';
import Stripe from 'stripe';
import Payment from '../models/Payment.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import Enrollment from '../models/Enrollment.js';
import PromoCode from '../models/PromoCode.js';
import dotenv from 'dotenv';
dotenv.config();
const router = express.Router();

// Initialize Stripe with secret key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
// @desc    Create payment intent for course purchase
// @route   POST /api/payments/create-payment-intent
// @access  Public
router.post('/create-payment-intent', async (req, res) => {
  console.log('========================================');
  console.log('🎯 [START] Create Payment Intent Request');
  console.log('========================================');

  try {
    const { courseId, userId, promoCode } = req.body;
    console.log('🟢 Step 1: Incoming Request Body:', req.body);

    // ✅ Validate required fields
    if (!courseId || !userId) {
      console.log('❌ Validation Failed: Missing courseId or userId');
      return res.status(400).json({
        success: false,
        message: 'Course ID and User ID are required',
      });
    }

    // ✅ Fetch course details
    console.log('🟢 Step 2: Fetching Course Details for ID:', courseId);
    const course = await Course.findById(courseId);

    if (!course) {
      console.log('❌ Course Not Found for ID:', courseId);
      return res.status(404).json({
        success: false,
        message: 'Course not found',
      });
    }

    console.log('✅ Course Found:', {
      title: course.title,
      price: course.price,
      status: course.status,
    });

    // ✅ Check if course is available for purchase
    if (course.status !== 'Published') {
      console.log('❌ Course Not Available: Status =', course.status);
      return res.status(400).json({
        success: false,
        message: 'Course not available for purchase',
      });
    }

    // ✅ Check if user already purchased the course
    console.log('🟢 Step 3: Checking Existing Payment for User:', userId);
    const existingPayment = await Payment.findOne({
      student: userId,
      course: courseId,
      status: 'succeeded',
    });

    if (existingPayment) {
      console.log('⚠️ Payment Already Exists for this Course:', existingPayment._id);
      return res.status(400).json({
        success: false,
        message: 'Course already purchased',
      });
    }

    // ✅ Validate and apply promo code if provided
    let finalAmount = course.price;
    let appliedPromoCode = null;
    let discountAmount = 0;

    if (promoCode) {
      console.log('🟢 Step 4: Validating Promo Code:', promoCode);
      const promo = await PromoCode.findOne({ code: promoCode.toUpperCase() });

      if (promo) {
        const validation = promo.isValid(course.price);
        if (validation.valid) {
          const discountInfo = promo.calculateDiscount(course.price);
          finalAmount = discountInfo.finalAmount;
          discountAmount = discountInfo.discount;
          appliedPromoCode = promo._id;
          console.log('✅ Promo Code Applied:', {
            code: promo.code,
            discount: discountAmount,
            finalAmount: finalAmount
          });
        } else {
          console.log('❌ Promo Code Validation Failed:', validation.message);
          return res.status(400).json({
            success: false,
            message: validation.message
          });
        }
      } else {
        console.log('❌ Promo Code Not Found');
        return res.status(404).json({
          success: false,
          message: 'Invalid promo code'
        });
      }
    }

    // ✅ Create Stripe payment intent
    console.log('🟢 Step 5: Creating Stripe Payment Intent...');
    console.log('   💵 Original Amount (USD):', course.price);
    console.log('   💵 Final Amount (USD):', finalAmount);
    console.log('   💵 Discount (USD):', discountAmount);
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(finalAmount * 100), // convert to cents
      currency: 'usd',
      metadata: {
        courseId: courseId,
        userId: userId,
        courseTitle: course.title,
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : '',
        originalAmount: course.price.toString(),
        discountAmount: discountAmount.toString()
      },
    });

    console.log('✅ Stripe Payment Intent Created:', {
      id: paymentIntent.id,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
      status: paymentIntent.status,
    });

    // ✅ Save payment record in database
    console.log('🟢 Step 6: Creating Payment Record in DB...');
    const payment = await Payment.create({
      student: userId,
      course: courseId,
      amount: finalAmount,
      originalAmount: course.price,
      discountAmount: discountAmount,
      promoCode: appliedPromoCode,
      stripePaymentIntentId: paymentIntent.id,
      status: 'pending',
      metadata: {
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : null
      }
    });

    console.log('✅ Payment Record Created:', {
      id: payment._id,
      student: payment.student,
      course: payment.course,
      status: payment.status,
    });

    // ✅ Send success response
    console.log('🟢 Step 7: Sending Response Back to Client...');
    console.log('========================================');
    console.log('🏁 [END] Payment Intent Created Successfully');
    console.log('========================================\n');

    res.json({
      success: true,
      data: {
        clientSecret: paymentIntent.client_secret,
        paymentId: payment._id,
        amount: finalAmount,
        originalAmount: course.price,
        discountAmount: discountAmount,
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : null,
        course: {
          id: course._id,
          title: course.title,
          instructor: course.instructor,
        },
      },
    });
  } catch (error) {
    console.error('💥 [ERROR] Create Payment Intent Failed:', error.message);
    console.error('Stack Trace:', error.stack);
    console.log('========================================\n');

    res.status(500).json({
      success: false,
      message: 'Error creating payment intent',
      error: error.message,
    });
  }
});


// @desc    Confirm payment and enroll student
// @route   POST /api/payments/confirm
// @access  Public
router.post('/confirm', async (req, res) => {
  console.log('========================================');
  console.log('🎯 [START] Confirm Payment Request');
  console.log('========================================');

  try {
    const { paymentIntentId } = req.body;
    console.log('🟢 Step 1: Payment Intent ID:', paymentIntentId);

    if (!paymentIntentId) {
      console.log('❌ Validation Failed: Payment Intent ID is required');
      return res.status(400).json({
        success: false,
        message: 'Payment Intent ID is required'
      });
    }

    // Retrieve payment intent from Stripe
    console.log('🟢 Step 2: Retrieving Payment Intent from Stripe...');
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    console.log('✅ Payment Intent Retrieved:', {
      id: paymentIntent.id,
      status: paymentIntent.status,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency
    });

    // Find payment record
    console.log('🟢 Step 3: Finding Payment Record in Database...');
    const payment = await Payment.findOne({
      stripePaymentIntentId: paymentIntentId
    }).populate('student').populate('course').populate('liveSession');

    if (!payment) {
      console.log('❌ Payment Record Not Found for Payment Intent ID:', paymentIntentId);
      return res.status(404).json({
        success: false,
        message: 'Payment record not found'
      });
    }

    console.log('✅ Payment Record Found:', {
      id: payment._id,
      student: payment.student._id,
      course: payment.course?._id,
      liveSession: payment.liveSession?._id,
      type: payment.type,
      status: payment.status
    });

    // Update payment status based on Stripe status
    if (paymentIntent.status === 'succeeded') {
      console.log('🟢 Step 4: Payment Succeeded - Processing Enrollment...');
      
      payment.status = 'succeeded';
      payment.paidAt = new Date();
      
      // Safely get receipt URL from charges
      let receiptUrl = null;
      try {
        if (paymentIntent.charges && paymentIntent.charges.data && paymentIntent.charges.data.length > 0) {
          receiptUrl = paymentIntent.charges.data[0].receipt_url || null;
          console.log('✅ Receipt URL retrieved:', receiptUrl);
        } else {
          console.log('ℹ️ No charges data available for receipt URL');
        }
      } catch (chargeError) {
        console.log('⚠️ Could not retrieve receipt URL:', chargeError.message);
      }
      payment.receiptUrl = receiptUrl;
      await payment.save();
      console.log('✅ Payment record updated successfully');

      // Increment promo code usage count if promo code was applied
      if (payment.promoCode) {
        console.log('🟢 Step 4.5: Incrementing Promo Code Usage...');
        await PromoCode.findByIdAndUpdate(payment.promoCode, {
          $inc: { usedCount: 1 }
        });
        console.log('✅ Promo code usage count incremented');
      }

      // Handle enrollment based on payment type
      if (payment.type === 'live_session') {
        // Handle live session enrollment
        console.log('🟢 Step 5: Creating Live Session Enrollment Record...');
        const LiveSessionEnrollment = (await import('../models/LiveSessionEnrollment.js')).default;
        const LiveSession = (await import('../models/LiveSession.js')).default;
        
        const enrollment = await LiveSessionEnrollment.create({
          student: payment.student._id,
          liveSession: payment.liveSession._id,
          amount: payment.amount,
          enrollmentDate: new Date(),
          accessStartDate: new Date(),
          status: 'approved',
          paymentStatus: 'completed',
          paymentId: payment._id
        });
        console.log('✅ Live session enrollment created:', enrollment._id);

        // Add to user's enrolled live sessions
        console.log('🟢 Step 6: Updating User Enrolled Live Sessions...');
        await User.findByIdAndUpdate(payment.student._id, {
          $addToSet: {
            enrolledLiveSessions: {
              liveSession: payment.liveSession._id,
              enrolledAt: new Date(),
              enrollmentDate: new Date()
            }
          }
        });
        console.log('✅ User enrolled live sessions updated');

        // Add to live session's enrolled students
        console.log('🟢 Step 7: Updating Live Session Enrolled Students...');
        await LiveSession.findByIdAndUpdate(payment.liveSession._id, {
          $addToSet: {
            enrolledStudents: {
              student: payment.student._id,
              enrolledAt: new Date(),
              enrollmentDate: new Date()
            }
          }
        });
        console.log('✅ Live session enrolled students updated');
      } else {
        // Handle course enrollment (existing logic)
        console.log('🟢 Step 5: Creating Course Enrollment Record...');
        const enrollment = await Enrollment.create({
          student: payment.student._id,
          course: payment.course._id,
          status: 'approved',
          reviewedAt: new Date()
        });
        console.log('✅ Course enrollment created:', enrollment._id);

        // Add to user's enrolled courses
        console.log('🟢 Step 6: Updating User Enrolled Courses...');
        await User.findByIdAndUpdate(payment.student._id, {
          $addToSet: {
            enrolledCourses: {
              course: payment.course._id,
              enrolledAt: new Date(),
              progress: 0
            }
          }
        });
        console.log('✅ User enrolled courses updated');

        // Add to course's enrolled students
        console.log('🟢 Step 7: Updating Course Enrolled Students...');
        await Course.findByIdAndUpdate(payment.course._id, {
          $addToSet: {
            enrolledStudents: {
              student: payment.student._id,
              enrolledAt: new Date()
            }
          }
        });
        console.log('✅ Course enrolled students updated');
      }

      console.log('========================================');
      console.log('🏁 [END] Payment Confirmation Successful');
      console.log('========================================\n');

      res.json({
        success: true,
        message: 'Payment confirmed and enrollment successful',
        data: {
          payment,
          enrollment: payment.type === 'live_session' ? 'Live session enrollment' : 'Course enrollment',
          course: payment.course,
          liveSession: payment.liveSession
        }
      });
    } else if (paymentIntent.status === 'failed') {
      console.log('❌ Payment Failed - Status:', paymentIntent.status);
      payment.status = 'failed';
      payment.failureReason = paymentIntent.last_payment_error?.message || 'Payment failed';
      await payment.save();

      res.status(400).json({
        success: false,
        message: 'Payment failed',
        data: { payment }
      });
    } else {
      console.log('ℹ️ Payment Still Processing - Status:', paymentIntent.status);
      res.json({
        success: true,
        message: 'Payment still processing',
        data: { payment }
      });
    }
  } catch (error) {
    console.error('💥 [ERROR] Confirm Payment Failed:', error);
    console.log('========================================');
    console.log('🏁 [END] Payment Confirmation Failed');
    console.log('========================================\n');
    res.status(500).json({
      success: false,
      message: 'Error confirming payment'
    });
  }
});

// @desc    Get user's payment history
// @route   GET /api/payments/history
// @access  Public
router.get('/history', async (req, res) => {
  try {
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }

    const payments = await Payment.find({ student: userId })
      .populate('course', 'title instructor thumbnail')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: payments,
      count: payments.length
    });
  } catch (error) {
    console.error('Get payment history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment history'
    });
  }
});

// @desc    Get all payments (admin)
// @route   GET /api/payments
// @access  Public (for now)
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    let filter = {};
    if (status) filter.status = status;

    const payments = await Payment.find(filter)
      .populate('student', 'name email')
      .populate('course', 'title instructor')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Payment.countDocuments(filter);

    res.json({
      success: true,
      data: payments,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });
  } catch (error) {
    console.error('Get payments error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payments'
    });
  }
});

// @desc    Get payment statistics
// @route   GET /api/payments/stats
// @access  Public
router.get('/stats', async (req, res) => {
  try {
    const total = await Payment.countDocuments();
    const succeeded = await Payment.countDocuments({ status: 'succeeded' });
    const pending = await Payment.countDocuments({ status: 'pending' });
    const failed = await Payment.countDocuments({ status: 'failed' });

    // Calculate total revenue
    const revenueResult = await Payment.aggregate([
      { $match: { status: 'succeeded' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].total : 0;

    res.json({
      success: true,
      data: {
        total,
        succeeded,
        pending,
        failed,
        totalRevenue
      }
    });
  } catch (error) {
    console.error('Get payment stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payment statistics'
    });
  }
});

// @desc    Webhook endpoint for Stripe events
// @route   POST /api/payments/webhook
// @access  Public
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      console.log('PaymentIntent succeeded:', paymentIntent.id);
      
      // Update payment status
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: paymentIntent.id },
        { 
          status: 'succeeded',
          paidAt: new Date(),
          receiptUrl: paymentIntent.charges.data[0]?.receipt_url || null
        }
      );
      break;
      
    case 'payment_intent.payment_failed':
      const failedPayment = event.data.object;
      console.log('PaymentIntent failed:', failedPayment.id);
      
      // Update payment status
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: failedPayment.id },
        { 
          status: 'failed',
          failureReason: failedPayment.last_payment_error?.message || 'Payment failed'
        }
      );
      break;
      
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
});

export default router;
