import express from 'express';
import Course from '../models/Course.js';
import User from '../models/User.js';
import Enrollment from '../models/Enrollment.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// Test endpoint to check authentication
router.get('/test-auth', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    res.json({
      success: true,
      message: 'Authentication successful',
      data: {
        userId: req.user.id,
        userRole: req.user.role,
        userName: user?.name,
        userEmail: user?.email
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Authentication test failed'
    });
  }
});

// All routes require authentication (any logged-in user)
router.use(protect);

// @desc    Debug endpoint to check user enrollment status
// @route   GET /api/student-courses/debug/:courseId
// @access  Private/Student
router.get('/debug/:courseId', async (req, res) => {
  try {
    const { courseId } = req.params;

    // Get user details
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Get course details
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    // Check enrollment status
    const isEnrolled = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === courseId
    );

    // Get enrollment requests for this user and course
    const enrollmentRequest = await Enrollment.findOne({
      student: req.user.id,
      course: courseId
    });

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          enrolledCoursesCount: user.enrolledCourses.length,
          enrolledCourses: user.enrolledCourses.map(ec => ({
            course: ec.course,
            enrolledAt: ec.enrolledAt
          }))
        },
        course: {
          id: course._id,
          title: course.title,
          enrolledStudentsCount: course.enrolledStudents.length
        },
        isEnrolled: isEnrolled,
        enrollmentRequest: enrollmentRequest ? {
          id: enrollmentRequest._id,
          status: enrollmentRequest.status,
          requestedAt: enrollmentRequest.requestedAt,
          reviewedAt: enrollmentRequest.reviewedAt
        } : null
      }
    });
  } catch (error) {
    console.error('Debug enrollment error:', error);
    res.status(500).json({
      success: false,
      message: 'Error debugging enrollment status'
    });
  }
});

// @desc    Get single course for enrolled students
// @route   GET /api/student-courses/:id
// @access  Private/Student
router.get('/:id', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id)
      .populate({
        path: 'parts',
        options: { sort: { order: 1 } },
        populate: {
          path: 'topics',
          options: { sort: { order: 1 } },
          populate: {
            path: 'chapters',
            options: { sort: { order: 1 } },
            populate: [
              { path: 'videos', select: 'title description duration order' },
              { path: 'quizzes', select: 'title description timeLimit passingScore' }
            ]
          }
        }
      })
      .populate('enrolledStudents.student', 'name email');

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolledInUser = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === course._id.toString()
    );

    // Also check if there's an approved enrollment request
    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: course._id,
      status: 'approved'
    });

    const isEnrolled = isEnrolledInUser || !!approvedEnrollment;

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to access it'
      });
    }

    res.json({
      success: true,
      data: course
    });
  } catch (error) {
    console.error('Get course for student error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching course'
    });
  }
});

export default router;
