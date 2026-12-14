import express from 'express';
import Quiz from '../models/Quiz.js';
import User from '../models/User.js';
import Enrollment from '../models/Enrollment.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication (any logged-in user)
router.use(protect);

// @desc    Get quizzes by chapter for enrolled students
// @route   GET /api/student-quizzes/chapter/:chapterId
// @access  Private/Student
router.get('/chapter/:chapterId', async (req, res) => {
  try {
    const { chapterId } = req.params;

    const quizzes = await Quiz.find({
      chapter: chapterId,
      isPublished: true
    })
      .populate('course', 'title')
      .populate('chapter', 'title')
      .select('title description timeLimit passingScore maxAttempts order isPublished questions')
      .sort({ order: 1 });

    res.json({
      success: true,
      data: quizzes
    });
  } catch (error) {
    console.error('Get quizzes by chapter error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quizzes by chapter'
    });
  }
});

// @desc    Get quizzes by course for enrolled students
// @route   GET /api/student-quizzes/course/:courseId
// @access  Private/Student
router.get('/course/:courseId', async (req, res) => {
  try {
    const { courseId } = req.params;

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolledInUser = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === courseId
    );

    // Also check if there's an approved enrollment request
    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: courseId,
      status: 'approved'
    });

    const isEnrolled = isEnrolledInUser || !!approvedEnrollment;

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to view quizzes'
      });
    }

    const quizzes = await Quiz.find({
      course: courseId,
      isPublished: true
    })
      .populate('course', 'title')
      .populate('chapter', 'title')
      .sort({ order: 1 });

    res.json({
      success: true,
      data: quizzes
    });
  } catch (error) {
    console.error('Get quizzes by course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quizzes'
    });
  }
});

// @desc    Get single quiz for taking
// @route   GET /api/student-quizzes/:id
// @access  Private/Student
router.get('/:id', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id)
      .populate('course', 'title')
      .populate('chapter', 'title');

    console.log('Student quiz request for quiz:', req.params.id);

    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    console.log('Quiz found successfully');
    console.log('Quiz isPublished:', quiz.isPublished);
    console.log('User role:', req.user.role);

    // Allow admins to access unpublished quizzes, but students need published quizzes
    if (!quiz.isPublished && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'This quiz is not published yet. Please contact your instructor.'
      });
    }

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolledInUser = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === quiz.course._id.toString()
    );

    // Also check if there's an approved enrollment request
    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: quiz.course._id,
      status: 'approved'
    });

    const isEnrolled = isEnrolledInUser || !!approvedEnrollment;

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to take the quiz'
      });
    }

    console.log('Returning quiz data successfully');

    res.json({
      success: true,
      data: quiz
    });
  } catch (error) {
    console.error('Get quiz for student error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz'
    });
  }
});

export default router;
