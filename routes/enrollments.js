import express from 'express';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import PromoCode from '../models/PromoCode.js';
import LiveSession from '../models/LiveSession.js';
import LiveSessionEnrollment from '../models/LiveSessionEnrollment.js';
// removed import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// @desc    Check if user is enrolled in a specific course
// @route   GET /api/enrollments/check/:courseId
// @access  Public (for now)
router.get('/check/:courseId', async (req, res) => {
  try {
    const { courseId } = req.params;

    // Use provided userId or default student ID since auth is removed
    const userId = req.query.userId || '000000000000000000000000';

    // For public access, create a default user object instead of querying database
    const user = {
      _id: userId,
      name: 'Public User',
      role: 'student',
      enrolledCourses: []
    };

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    const isEnrolledInUser = user.enrolledCourses.some(
      (enrollment) => enrollment.course.toString() === courseId
    );

    const approvedEnrollment = await Enrollment.findOne({
      student: userId,
      course: courseId,
      status: 'approved',
    });

    const enrollmentRequest = await Enrollment.findOne({
      student: userId,
      course: courseId,
    });

    const isEnrolled = isEnrolledInUser || !!approvedEnrollment;

    res.json({
      success: true,
      data: {
        courseId,
        isEnrolled,
        enrollmentStatus: {
          inUserCourses: isEnrolledInUser,
          hasApprovedRequest: !!approvedEnrollment,
          hasAnyRequest: !!enrollmentRequest,
          requestStatus: enrollmentRequest?.status || null,
          requestId: enrollmentRequest?._id || null,
        },
        user: {
          id: user._id,
          name: user.name,
          role: user.role,
        },
        course: {
          id: course._id,
          title: course.title,
          status: course.status,
        },
      },
    });
  } catch (error) {
    console.error('Check enrollment error:', error);
    res.status(500).json({ success: false, message: 'Error checking enrollment status' });
  }
});

// @desc    Free enrollment with 100% discount voucher
// @route   POST /api/enrollments/free-enrollment
// @access  Public
router.post('/free-enrollment', async (req, res) => {
  try {
    const { courseId, userId, promoCode, isLiveSession } = req.body;

    if (!courseId || !userId) {
      return res.status(400).json({
        success: false,
        message: 'Course ID and User ID are required'
      });
    }

    // Validate promo code if provided
    let promo = null;
    if (promoCode) {
      promo = await PromoCode.findOne({ code: promoCode.toUpperCase() });

      if (!promo) {
        return res.status(400).json({
          success: false,
          message: 'Invalid promo code'
        });
      }

      // Get course/session price
      let price = 0;
      if (isLiveSession) {
        const session = await LiveSession.findById(courseId);
        if (!session) {
          return res.status(404).json({ success: false, message: 'Live session not found' });
        }
        price = session.price;
      } else {
        const course = await Course.findById(courseId);
        if (!course) {
          return res.status(404).json({ success: false, message: 'Course not found' });
        }
        price = course.price;
      }

      // Validate promo code
      const validation = promo.isValid(price);
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          message: validation.message
        });
      }

      // Calculate discount
      const discountInfo = promo.calculateDiscount(price);

      // Ensure it's 100% discount
      if (discountInfo.finalAmount !== 0) {
        return res.status(400).json({
          success: false,
          message: 'This endpoint is only for 100% discount codes. Please use regular payment for partial discounts.'
        });
      }
    } else {
      return res.status(400).json({
        success: false,
        message: 'Promo code is required for free enrollment'
      });
    }

    // Handle live session enrollment
    if (isLiveSession) {
      const session = await LiveSession.findById(courseId);
      if (!session) {
        return res.status(404).json({ success: false, message: 'Live session not found' });
      }

      // Check if already enrolled
      const existingEnrollment = await LiveSessionEnrollment.findOne({
        student: userId,
        liveSession: courseId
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
        liveSession: courseId,
        status: 'approved',
        paymentStatus: 'completed',
        amount: 0,
        promoCode: promo.code
      });

      // Increment promo code usage
      await promo.incrementUsage();

      return res.json({
        success: true,
        message: 'Successfully enrolled in live session with 100% discount',
        data: enrollment
      });
    }

    // Handle course enrollment
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    // Check if already enrolled
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isAlreadyEnrolled = user.enrolledCourses.some(
      enrollment => enrollment.course.toString() === courseId
    );

    if (isAlreadyEnrolled) {
      return res.status(400).json({
        success: false,
        message: 'Already enrolled in this course'
      });
    }

    // Create enrollment record
    const enrollment = await Enrollment.create({
      student: userId,
      course: courseId,
      status: 'approved',
      reviewedAt: new Date(),
      message: `Free enrollment with promo code: ${promo.code}`
    });

    // Add to user's enrolled courses
    await User.findByIdAndUpdate(userId, {
      $addToSet: {
        enrolledCourses: {
          course: courseId,
          enrolledAt: new Date(),
          progress: 0
        }
      }
    });

    // Add to course's enrolled students
    await Course.findByIdAndUpdate(courseId, {
      $addToSet: {
        enrolledStudents: {
          student: userId,
          enrolledAt: new Date()
        }
      }
    });

    // Increment promo code usage
    await promo.incrementUsage();

    res.json({
      success: true,
      message: 'Successfully enrolled in course with 100% discount',
      data: enrollment
    });
  } catch (error) {
    console.error('Free enrollment error:', error);
    res.status(500).json({
      success: false,
      message: 'Error processing free enrollment'
    });
  }
});

// @desc    Request course enrollment
// @route   POST /api/enrollments
// @access  Public
router.post('/', async (req, res) => {
  try {
    const { courseId, message, userId } = req.body;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    if (course.status !== 'Published') {
      return res.status(400).json({ success: false, message: 'Course not available for enrollment' });
    }

    // Use provided userId or default student ID since auth is removed
    const studentId = userId || '000000000000000000000000';

    const existingEnrollment = await Enrollment.findOne({ student: studentId, course: courseId });
    if (existingEnrollment) {
      return res.status(400).json({ success: false, message: 'Already requested enrollment' });
    }

    const enrollment = await Enrollment.create({
      student: studentId,
      course: courseId,
      message: message || '',
    });

    await enrollment.populate([
      { path: 'course', select: 'title description instructor' },
      { path: 'student', select: 'name email' },
    ]);

    res.status(201).json({
      success: true,
      message: 'Enrollment request submitted',
      data: enrollment,
    });
  } catch (error) {
    console.error('Enrollment request error:', error);
    res.status(500).json({ success: false, message: 'Error submitting enrollment request' });
  }
});

// @desc    Get user's enrollment requests
// @route   GET /api/enrollments/my-requests
// @access  Public
router.get('/my-requests', async (req, res) => {
  try {
    const userId = req.query.userId  // Use default if not provided
    const enrollments = await Enrollment.find({ student: userId })
      .populate('course', 'title description instructor thumbnail price')
      .sort({ requestedAt: -1 });

    res.json({ success: true, data: enrollments, count: enrollments.length });
  } catch (error) {
    console.error('Get enrollment requests error:', error);
    res.status(500).json({ success: false, message: 'Error fetching enrollment requests' });
  }
});

// @desc    Get user's enrolled courses with progress
// @route   GET /api/enrollments/my-enrolled-courses
// @access  Public
router.get('/my-enrolled-courses', async (req, res) => {
  try {
    const userId = req.query.userId || '000000000000000000000000';

    // Get user with enrolled courses
    const user = await User.findById(userId)
      .populate({
        path: 'enrolledCourses.course',
        select: 'title description instructor thumbnail price status'
      });

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Get progress for each course
    const coursesWithProgress = await Promise.all(
      user.enrolledCourses.map(async (enrollment) => {
        try {
          // Get course progress using the progress service
          const Chapter = (await import('../models/Chapter.js')).default;
          const Progress = (await import('../models/Progress.js')).default;

          const chapters = await Chapter.find({ course: enrollment.course._id });
          const progressData = await Progress.find({
            student: userId,
            chapter: { $in: chapters.map(ch => ch._id) }
          });

          const totalChapters = chapters.length;
          const completedChapters = progressData.filter(p => p.isCompleted).length;
          const progressPercentage = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

          return {
            course: enrollment.course,
            enrolledAt: enrollment.enrolledAt,
            progress: progressPercentage,
            totalChapters,
            completedChapters,
            chapters: chapters.map(chapter => {
              const chapterProgress = progressData.find(p => p.chapter.toString() === chapter._id.toString());
              return {
                chapterId: chapter._id,
                title: chapter.title,
                isCompleted: chapterProgress ? chapterProgress.isCompleted : false,
                completedAt: chapterProgress ? chapterProgress.completedAt : null
              };
            })
          };
        } catch (error) {
          console.error(`Error getting progress for course ${enrollment.course._id}:`, error);
          return {
            course: enrollment.course,
            enrolledAt: enrollment.enrolledAt,
            progress: 0,
            totalChapters: 0,
            completedChapters: 0,
            chapters: []
          };
        }
      })
    );

    res.json({
      success: true,
      data: coursesWithProgress,
      count: coursesWithProgress.length
    });
  } catch (error) {
    console.error('Get enrolled courses error:', error);
    res.status(500).json({ success: false, message: 'Error fetching enrolled courses' });
  }
});

// @desc    Get all enrollment requests
// @route   GET /api/enrollments
// @access  Public
router.get('/', async (req, res) => {
  try {
    console.log(req)
    const { status, page = 1, limit = 10 } = req.query;
    let filter = {};
    if (status) filter.status = status;

    const enrollments = await Enrollment.find(filter)
      .populate('course', 'title description instructor')
      .populate('student', 'name email')
      .populate('reviewedBy', 'name')
      .sort({ requestedAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Enrollment.countDocuments(filter);

    res.json({
      success: true,
      data: enrollments,
      pagination: { current: parseInt(page), pages: Math.ceil(total / limit), total },
    });
  } catch (error) {
    console.error('Get enrollments error:', error);
    res.status(500).json({ success: false, message: 'Error fetching enrollment requests' });
  }
});

// @desc    Approve enrollment request
// @route   PUT /api/enrollments/:id/approve
// @access  Public
router.put('/:id/approve', async (req, res) => {
  try {
    const enrollment = await Enrollment.findById(req.params.id).populate('student').populate('course');
    if (!enrollment) return res.status(404).json({ success: false, message: 'Enrollment not found' });

    if (enrollment.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Already processed' });
    }

    enrollment.status = 'approved';
    enrollment.reviewedAt = new Date();
    await enrollment.save();

    await Course.findByIdAndUpdate(enrollment.course._id, {
      $addToSet: { enrolledStudents: { student: enrollment.student._id, enrolledAt: new Date() } },
    });

    await User.findByIdAndUpdate(enrollment.student._id, {
      $addToSet: {
        enrolledCourses: { course: enrollment.course._id, enrolledAt: new Date(), progress: 0 },
      },
    });

    res.json({ success: true, message: 'Approved', data: enrollment });
  } catch (error) {
    console.error('Approve enrollment error:', error);
    res.status(500).json({ success: false, message: 'Error approving enrollment request' });
  }
});

// @desc    Reject enrollment request
// @route   PUT /api/enrollments/:id/reject
// @access  Public
router.put('/:id/reject', async (req, res) => {
  try {
    const { rejectionReason } = req.body;
    const enrollment = await Enrollment.findById(req.params.id);
    if (!enrollment) return res.status(404).json({ success: false, message: 'Not found' });

    if (enrollment.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Already processed' });
    }

    enrollment.status = 'rejected';
    enrollment.reviewedAt = new Date();
    enrollment.rejectionReason = rejectionReason || '';
    await enrollment.save();

    res.json({ success: true, message: 'Rejected', data: enrollment });
  } catch (error) {
    console.error('Reject enrollment error:', error);
    res.status(500).json({ success: false, message: 'Error rejecting enrollment request' });
  }
});

// @desc    Get enrollment stats
// @route   GET /api/enrollments/stats
// @access  Public
router.get('/stats', async (req, res) => {
  try {
    const total = await Enrollment.countDocuments();
    const pending = await Enrollment.countDocuments({ status: 'pending' });
    const approved = await Enrollment.countDocuments({ status: 'approved' });
    const rejected = await Enrollment.countDocuments({ status: 'rejected' });

    res.json({ success: true, data: { total, pending, approved, rejected } });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ success: false, message: 'Error fetching stats' });
  }
});

// @desc    Update enrollment status (approve/reject approved enrollments)
// @route   PUT /api/enrollments/:id/status
// @access  Private/Admin
router.put('/:id/status', async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;

    if (!['approved', 'rejected', 'pending'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status. Must be approved, rejected, or pending'
      });
    }

    const enrollment = await Enrollment.findById(req.params.id)
      .populate('student')
      .populate('course');

    if (!enrollment) {
      return res.status(404).json({
        success: false,
        message: 'Enrollment not found'
      });
    }

    const oldStatus = enrollment.status;
    enrollment.status = status;
    enrollment.reviewedAt = new Date();

    if (status === 'rejected' && rejectionReason) {
      enrollment.rejectionReason = rejectionReason;
    }

    await enrollment.save();

    // If changing from approved to rejected, remove from user's enrolled courses
    if (oldStatus === 'approved' && status === 'rejected') {
      await User.findByIdAndUpdate(enrollment.student._id, {
        $pull: { enrolledCourses: { course: enrollment.course._id } }
      });

      await Course.findByIdAndUpdate(enrollment.course._id, {
        $pull: { enrolledStudents: { student: enrollment.student._id } }
      });
    }

    // If changing from rejected/pending to approved, add to user's enrolled courses
    if (oldStatus !== 'approved' && status === 'approved') {
      await User.findByIdAndUpdate(enrollment.student._id, {
        $addToSet: {
          enrolledCourses: {
            course: enrollment.course._id,
            enrolledAt: new Date(),
            progress: 0
          }
        }
      });

      await Course.findByIdAndUpdate(enrollment.course._id, {
        $addToSet: {
          enrolledStudents: {
            student: enrollment.student._id,
            enrolledAt: new Date()
          }
        }
      });
    }

    res.json({
      success: true,
      message: `Enrollment ${status} successfully`,
      data: enrollment
    });
  } catch (error) {
    console.error('Update enrollment status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating enrollment status'
    });
  }
});

// @desc    Revoke approved enrollment
// @route   PUT /api/enrollments/:id/revoke
// @access  Private/Admin
router.put('/:id/revoke', async (req, res) => {
  try {
    const { reason } = req.body;

    const enrollment = await Enrollment.findById(req.params.id)
      .populate('student')
      .populate('course');

    if (!enrollment) {
      return res.status(404).json({
        success: false,
        message: 'Enrollment not found'
      });
    }

    if (enrollment.status !== 'approved') {
      return res.status(400).json({
        success: false,
        message: 'Can only revoke approved enrollments'
      });
    }

    // Update enrollment status
    enrollment.status = 'rejected';
    enrollment.reviewedAt = new Date();
    enrollment.rejectionReason = reason || 'Enrollment revoked by admin';
    await enrollment.save();

    // Remove from user's enrolled courses
    await User.findByIdAndUpdate(enrollment.student._id, {
      $pull: { enrolledCourses: { course: enrollment.course._id } }
    });

    // Remove from course's enrolled students
    await Course.findByIdAndUpdate(enrollment.course._id, {
      $pull: { enrolledStudents: { student: enrollment.student._id } }
    });

    res.json({
      success: true,
      message: 'Enrollment revoked successfully',
      data: enrollment
    });
  } catch (error) {
    console.error('Revoke enrollment error:', error);
    res.status(500).json({
      success: false,
      message: 'Error revoking enrollment'
    });
  }
});

export default router;
