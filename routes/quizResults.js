import express from 'express';
import mongoose from 'mongoose';
import QuizResult from '../models/QuizResult.js';
import Quiz from '../models/Quiz.js';
import Course from '../models/Course.js';
import Chapter from '../models/Chapter.js';
import User from '../models/User.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// @desc    Submit quiz answers
// @route   POST /api/quiz-results
// @access  Private/Student
router.post('/', protect, authorize('student'), async (req, res) => {
  try {
    const { quizId, answers, timeSpent } = req.body;

    // Get quiz with questions
    const quiz = await Quiz.findById(quizId).populate('course chapter');
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolled = user.enrolledCourses.some(enrollment => 
      enrollment.course.toString() === quiz.course._id.toString()
    );

    if (!isEnrolled) {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to take the quiz'
      });
    }

    // Get previous attempts for this quiz
    const previousAttempts = await QuizResult.find({
      student: req.user.id,
      quiz: quizId
    });

    const attemptNumber = previousAttempts.length + 1;

    // Check if max attempts exceeded
    if (attemptNumber > quiz.maxAttempts) {
      return res.status(400).json({
        success: false,
        message: `Maximum attempts (${quiz.maxAttempts}) exceeded for this quiz`
      });
    }

    // Process answers and calculate score
    let totalScore = 0;
    let totalPoints = 0;
    const processedAnswers = [];

    quiz.questions.forEach((question, index) => {
      const userAnswer = answers[index] || '';
      const correctAnswer = question.correctAnswer || 
        (question.options.find(opt => opt.isCorrect)?.text || '');
      
      const isCorrect = userAnswer.toLowerCase().trim() === correctAnswer.toLowerCase().trim();
      const points = isCorrect ? question.points : 0;
      
      totalScore += points;
      totalPoints += question.points;

      processedAnswers.push({
        questionId: question._id,
        question: question.question,
        selectedAnswer: userAnswer,
        correctAnswer: correctAnswer,
        isCorrect: isCorrect,
        points: points,
        explanation: question.explanation || '',
        legalReasoning: question.legalReasoning || ''
      });
    });

    const percentage = totalPoints > 0 ? Math.round((totalScore / totalPoints) * 100) : 0;
    const passed = percentage >= quiz.passingScore;

    // Create quiz result
    const quizResult = await QuizResult.create({
      student: req.user.id,
      quiz: quizId,
      course: quiz.course._id,
      chapter: quiz.chapter._id,
      answers: processedAnswers,
      score: totalScore,
      totalPoints: totalPoints,
      percentage: percentage,
      passed: passed,
      timeSpent: timeSpent,
      attemptNumber: attemptNumber,
      startedAt: new Date(Date.now() - timeSpent * 60 * 1000), // Approximate start time
      completedAt: new Date()
    });

    // Populate the result
    await quizResult.populate([
      { path: 'student', select: 'name email' },
      { path: 'quiz', select: 'title description passingScore maxAttempts' },
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' }
    ]);

    res.status(201).json({
      success: true,
      message: 'Quiz submitted successfully',
      data: {
        resultId: quizResult._id,
        score: totalScore,
        totalPoints: totalPoints,
        percentage: percentage,
        passed: passed,
        attemptNumber: attemptNumber
      }
    });
  } catch (error) {
    console.error('Submit quiz error:', error);
    res.status(500).json({
      success: false,
      message: 'Error submitting quiz'
    });
  }
});

// @desc    Get quiz result by ID
// @route   GET /api/quiz-results/:id
// @access  Private/Student
router.get('/:id', protect, authorize('student'), async (req, res) => {
  try {
    const quizResult = await QuizResult.findById(req.params.id)
      .populate('student', 'name email')
      .populate('quiz', 'title description passingScore maxAttempts')
      .populate('course', 'title')
      .populate('chapter', 'title');

    if (!quizResult) {
      return res.status(404).json({
        success: false,
        message: 'Quiz result not found'
      });
    }

    // Check if user owns this result or is admin
    if (quizResult.student._id.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    res.json({
      success: true,
      data: quizResult
    });
  } catch (error) {
    console.error('Get quiz result error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz result'
    });
  }
});

// @desc    Get quiz results by quiz ID for current user
// @route   GET /api/quiz-results/quiz/:quizId
// @access  Private/Student
router.get('/quiz/:quizId', protect, authorize('student'), async (req, res) => {
  try {
    const { quizId } = req.params;

    const quizResults = await QuizResult.find({
      student: req.user.id,
      quiz: quizId
    })
      .populate('quiz', 'title description maxAttempts')
      .sort({ attemptNumber: 1 });

    res.json({
      success: true,
      data: quizResults
    });
  } catch (error) {
    console.error('Get quiz results by quiz ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz results'
    });
  }
});

// @desc    Get quiz history for a course
// @route   GET /api/quiz-results/course/:courseId
// @access  Private/Student
router.get('/course/:courseId', protect, authorize('student'), async (req, res) => {
  try {
    const { courseId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolled = user.enrolledCourses.some(enrollment => 
      enrollment.course.toString() === courseId
    );

    if (!isEnrolled && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to view quiz history'
      });
    }

    const quizResults = await QuizResult.find({ 
      student: req.user.id, 
      course: courseId 
    })
      .populate('quiz', 'title description')
      .populate('chapter', 'title')
      .sort({ completedAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await QuizResult.countDocuments({ 
      student: req.user.id, 
      course: courseId 
    });

    res.json({
      success: true,
      data: quizResults,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });
  } catch (error) {
    console.error('Get quiz history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz history'
    });
  }
});

// @desc    Get all quiz results (Admin)
// @route   GET /api/quiz-results
// @access  Private/Admin
router.get('/', protect, authorize('admin'), async (req, res) => {
  try {
    const { page = 1, limit = 10, courseId, studentId } = req.query;
    
    let filter = {};
    if (courseId) filter.course = courseId;
    if (studentId) filter.student = studentId;

    const quizResults = await QuizResult.find(filter)
      .populate('student', 'name email')
      .populate('quiz', 'title description')
      .populate('course', 'title')
      .populate('chapter', 'title')
      .sort({ completedAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await QuizResult.countDocuments(filter);

    res.json({
      success: true,
      data: quizResults,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / limit),
        total
      }
    });
  } catch (error) {
    console.error('Get quiz results error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz results'
    });
  }
});

// @desc    Get quiz statistics
// @route   GET /api/quiz-results/stats/:courseId
// @access  Private/Student
router.get('/stats/:courseId', protect, authorize('student'), async (req, res) => {
  try {
    const { courseId } = req.params;

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolled = user.enrolledCourses.some(enrollment => 
      enrollment.course.toString() === courseId
    );

    if (!isEnrolled && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course to view statistics'
      });
    }

    const stats = await QuizResult.aggregate([
      { $match: { student: req.user._id, course: new mongoose.Types.ObjectId(courseId) } },
      {
        $group: {
          _id: null,
          totalAttempts: { $sum: 1 },
          passedAttempts: { $sum: { $cond: ['$passed', 1, 0] } },
          averageScore: { $avg: '$percentage' },
          bestScore: { $max: '$percentage' },
          totalTimeSpent: { $sum: '$timeSpent' }
        }
      }
    ]);

    const result = stats[0] || {
      totalAttempts: 0,
      passedAttempts: 0,
      averageScore: 0,
      bestScore: 0,
      totalTimeSpent: 0
    };

    res.json({
      success: true,
      data: {
        totalAttempts: result.totalAttempts,
        passedAttempts: result.passedAttempts,
        averageScore: Math.round(result.averageScore || 0),
        bestScore: result.bestScore || 0,
        totalTimeSpent: result.totalTimeSpent || 0
      }
    });
  } catch (error) {
    console.error('Get quiz stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz statistics'
    });
  }
});

export default router;
