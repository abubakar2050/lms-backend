import express from 'express';
import LiveSession from '../models/LiveSession.js';
import LiveSessionEnrollment from '../models/LiveSessionEnrollment.js';
import LiveSessionLecture from '../models/LiveSessionLecture.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import Stripe from 'stripe';
import dotenv from 'dotenv';

dotenv.config();
const router = express.Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// @desc    Get all live sessions
// @route   GET /api/live-sessions
// @access  Public
router.get('/', async (req, res) => {
  try {
    const { status, category, page = 1, limit = 10 } = req.query;
    
    const query = {};
    // Only show Published sessions to public
    query.status = 'Published';
    if (status) query.status = status;
    if (category) query.category = category;
    
    const liveSessions = await LiveSession.find(query)
      .populate('instructor', 'name email')
      .sort({ startDate: 1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
    
    const total = await LiveSession.countDocuments(query);
    
    res.json({
      success: true,
      data: {
        liveSessions,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
        total
      }
    });
  } catch (error) {
    console.error('Error fetching live sessions:', error);
    res.status(500).json({ success: false, message: 'Error fetching live sessions' });
  }
});

// @desc    Get single live session
// @route   GET /api/live-sessions/:id
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id)
      .populate('instructor', 'name email')
      .populate('enrolledStudents.student', 'name email')
      .populate({
        path: 'lectures',
        options: { sort: { dayNumber: 1 } }
      });
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    res.json({
      success: true,
      data: liveSession
    });
  } catch (error) {
    console.error('Error fetching live session:', error);
    res.status(500).json({ success: false, message: 'Error fetching live session' });
  }
});

// @desc    Enroll in live session
// @route   POST /api/live-sessions/:id/enroll
// @access  Public
router.post('/:id/enroll', async (req, res) => {
  try {
    const { userId } = req.body;
    const liveSessionId = req.params.id;
    
    // Validate required fields
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }
    
    // Check if live session exists
    const liveSession = await LiveSession.findById(liveSessionId);
    if (!liveSession) {
      return res.status(404).json({
        success: false,
        message: 'Live session not found'
      });
    }
    
    // Check if enrollment is open
    if (!liveSession.isEnrollmentOpen) {
      return res.status(400).json({
        success: false,
        message: 'Enrollment is not open for this live session'
      });
    }
    
    // Check if user is already enrolled
    const existingEnrollment = await LiveSessionEnrollment.findOne({
      student: userId,
      liveSession: liveSessionId
    });
    
    if (existingEnrollment) {
      return res.status(400).json({
        success: false,
        message: 'Already enrolled in this live session'
      });
    }
    
    // Create enrollment
    const enrollment = await LiveSessionEnrollment.create({
      student: userId,
      liveSession: liveSessionId,
      amount: liveSession.price,
      enrollmentDate: new Date(),
      accessStartDate: new Date() // Student can access from enrollment date onwards
    });
    
    // Add to live session's enrolled students
    await LiveSession.findByIdAndUpdate(liveSessionId, {
      $addToSet: {
        enrolledStudents: {
          student: userId,
          enrolledAt: new Date(),
          enrollmentDate: new Date()
        }
      }
    });
    
    // Add to user's enrolled live sessions
    await User.findByIdAndUpdate(userId, {
      $addToSet: {
        enrolledLiveSessions: {
          liveSession: liveSessionId,
          enrolledAt: new Date(),
          enrollmentDate: new Date()
        }
      }
    });
    
    res.status(201).json({
      success: true,
      message: 'Enrollment successful',
      data: enrollment
    });
  } catch (error) {
    console.error('Error enrolling in live session:', error);
    res.status(500).json({ success: false, message: 'Error enrolling in live session' });
  }
});

// @desc    Create payment intent for live session enrollment
// @route   POST /api/live-sessions/:id/create-payment-intent
// @access  Public
router.post('/:id/create-payment-intent', async (req, res) => {
  try {
    const { userId, promoCode } = req.body;
    const liveSessionId = req.params.id;
    
    // Validate required fields
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }
    
    // Check if live session exists
    const liveSession = await LiveSession.findById(liveSessionId);
    if (!liveSession) {
      return res.status(404).json({
        success: false,
        message: 'Live session not found'
      });
    }
    
    // Check if enrollment is open
    if (!liveSession.isEnrollmentOpen) {
      return res.status(400).json({
        success: false,
        message: 'Enrollment is not open for this live session'
      });
    }
    
    // Check if user is already enrolled
    const existingEnrollment = await LiveSessionEnrollment.findOne({
      student: userId,
      liveSession: liveSessionId
    });
    
    if (existingEnrollment) {
      return res.status(400).json({
        success: false,
        message: 'Already enrolled in this live session'
      });
    }

    // Validate and apply promo code if provided
    let finalAmount = liveSession.price;
    let appliedPromoCode = null;
    let discountAmount = 0;

    if (promoCode) {
      const PromoCode = (await import('../models/PromoCode.js')).default;
      const promo = await PromoCode.findOne({ code: promoCode.toUpperCase() });

      if (promo) {
        const validation = promo.isValid(liveSession.price);
        if (validation.valid && (promo.applicableTo === 'all' || promo.applicableTo === 'live_sessions')) {
          const discountInfo = promo.calculateDiscount(liveSession.price);
          finalAmount = discountInfo.finalAmount;
          discountAmount = discountInfo.discount;
          appliedPromoCode = promo._id;
        } else {
          return res.status(400).json({
            success: false,
            message: validation.message || 'Promo code is not applicable to live sessions'
          });
        }
      } else {
        return res.status(404).json({
          success: false,
          message: 'Invalid promo code'
        });
      }
    }
    
    // Create Stripe payment intent
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(finalAmount * 100), // convert to cents
      currency: 'usd',
      metadata: {
        liveSessionId: liveSessionId,
        userId: userId,
        liveSessionTitle: liveSession.title,
        type: 'live_session',
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : '',
        originalAmount: liveSession.price.toString(),
        discountAmount: discountAmount.toString()
      }
    });
    
    // Save payment record
    const payment = await Payment.create({
      student: userId,
      liveSession: liveSessionId,
      amount: finalAmount,
      originalAmount: liveSession.price,
      discountAmount: discountAmount,
      promoCode: appliedPromoCode,
      stripePaymentIntentId: paymentIntent.id,
      status: 'pending',
      type: 'live_session',
      metadata: {
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : null
      }
    });
    
    res.json({
      success: true,
      data: {
        clientSecret: paymentIntent.client_secret,
        paymentId: payment._id,
        amount: finalAmount,
        originalAmount: liveSession.price,
        discountAmount: discountAmount,
        promoCode: appliedPromoCode ? promoCode.toUpperCase() : null
      }
    });
  } catch (error) {
    console.error('Error creating payment intent:', error);
    res.status(500).json({ success: false, message: 'Error creating payment intent' });
  }
});

// @desc    Get user's live session enrollments
// @route   GET /api/live-sessions/my-enrollments/:userId
// @access  Public
router.get('/my-enrollments/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Validate userId
    if (!userId || userId === 'undefined' || userId === 'null') {
      return res.status(400).json({
        success: false,
        message: 'Valid user ID is required'
      });
    }
    
    const enrollments = await LiveSessionEnrollment.find({ student: userId })
      .populate('liveSession', 'title description instructor startDate endDate thumbnail status')
      .populate('paymentId', 'status paidAt')
      .sort({ enrollmentDate: -1 });
    
    res.json({
      success: true,
      data: enrollments
    });
  } catch (error) {
    console.error('Error fetching user enrollments:', error);
    res.status(500).json({ success: false, message: 'Error fetching enrollments' });
  }
});

// @desc    Get live session lectures for enrolled student
// @route   GET /api/live-sessions/:id/lectures/:userId
// @access  Public
router.get('/:id/lectures/:userId', async (req, res) => {
  try {
    const { id: liveSessionId, userId } = req.params;
    
    // Check if user is enrolled
    const enrollment = await LiveSessionEnrollment.findOne({
      student: userId,
      liveSession: liveSessionId,
      status: 'approved'
    });
    
    if (!enrollment) {
      return res.status(403).json({
        success: false,
        message: 'Not enrolled in this live session'
      });
    }
    
    // Get lectures with access control
    const lectures = await LiveSessionLecture.find({ liveSession: liveSessionId })
      .sort({ dayNumber: 1 });
    
    // Filter lectures based on enrollment date
    const accessibleLectures = lectures.filter(lecture => 
      enrollment.canAccessLecture(lecture.scheduledDate)
    );
    
    // Add attendance information for each lecture
    const lecturesWithAttendance = accessibleLectures.map(lecture => {
      const attendance = enrollment.getLectureAttendance(lecture._id);
      return {
        ...lecture.toObject(),
        attendance: attendance || null,
        canAccess: true
      };
    });
    
    res.json({
      success: true,
      data: {
        lectures: lecturesWithAttendance,
        enrollment: enrollment,
        totalLectures: lectures.length,
        accessibleLectures: accessibleLectures.length
      }
    });
  } catch (error) {
    console.error('Error fetching live session lectures:', error);
    res.status(500).json({ success: false, message: 'Error fetching lectures' });
  }
});

// @desc    Mark attendance for a lecture
// @route   POST /api/live-sessions/:id/lectures/:lectureId/attendance
// @access  Public
router.post('/:id/lectures/:lectureId/attendance', async (req, res) => {
  try {
    const { id: liveSessionId, lectureId } = req.params;
    const { userId, attended = true, duration = 0 } = req.body;
    
    // Check if user is enrolled
    const enrollment = await LiveSessionEnrollment.findOne({
      student: userId,
      liveSession: liveSessionId,
      status: 'approved'
    });
    
    if (!enrollment) {
      return res.status(403).json({
        success: false,
        message: 'Not enrolled in this live session'
      });
    }
    
    // Check if lecture exists
    const lecture = await LiveSessionLecture.findById(lectureId);
    if (!lecture) {
      return res.status(404).json({
        success: false,
        message: 'Lecture not found'
      });
    }
    
    // Check if user can access this lecture
    if (!enrollment.canAccessLecture(lecture.scheduledDate)) {
      return res.status(403).json({
        success: false,
        message: 'Cannot access this lecture based on enrollment date'
      });
    }
    
    // Mark attendance
    await enrollment.markAttendance(lectureId, attended, duration);
    
    // Also mark attendance in the lecture model
    await lecture.markAttendance(userId);
    
    res.json({
      success: true,
      message: 'Attendance marked successfully'
    });
  } catch (error) {
    console.error('Error marking attendance:', error);
    res.status(500).json({ success: false, message: 'Error marking attendance' });
  }
});

// @desc    Get live session statistics
// @route   GET /api/live-sessions/:id/stats
// @access  Public
router.get('/:id/stats', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id)
      .populate('enrolledStudents.student', 'name email')
      .populate('lectures');
    
    if (!liveSession) {
      return res.status(404).json({
        success: false,
        message: 'Live session not found'
      });
    }
    
    const stats = {
      totalEnrolled: liveSession.enrolledStudents.length,
      totalLectures: liveSession.lectures.length,
      completedLectures: liveSession.lectures.filter(l => l.status === 'Completed').length,
      upcomingLectures: liveSession.lectures.filter(l => l.status === 'Scheduled').length,
      currentStatus: liveSession.currentStatus,
      enrollmentOpen: liveSession.isEnrollmentOpen
    };
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('Error fetching live session stats:', error);
    res.status(500).json({ success: false, message: 'Error fetching statistics' });
  }
});

export default router;
