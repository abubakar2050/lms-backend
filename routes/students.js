import express from 'express';
import User from '../models/User.js';
import Chapter from '../models/Chapter.js';
import Progress from '../models/Progress.js';
import QuizResult from '../models/QuizResult.js';
import Quiz from '../models/Quiz.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Get all students
// @route   GET /api/students
// @access  Private/Admin
router.get('/', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      status, 
      search 
    } = req.query;

    // Build query for students only
    const query = { role: 'student' };
    
    if (status === 'active') query.isActive = true;
    if (status === 'inactive') query.isActive = false;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    const students = await User.find(query)
      .select('-password')
      .populate('enrolledCourses.course', 'title')
      .populate('completedCourses.course', 'title')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    // Calculate chapter progress for each student
    const studentsWithProgress = await Promise.all(
      students.map(async (student) => {
        try {
          // Get all chapters from enrolled courses
          // Filter out null courses (in case course was deleted or reference is broken)
          const enrolledCourseIds = student.enrolledCourses
            .filter(ec => ec.course && ec.course._id)
            .map(ec => ec.course._id);
          
          if (enrolledCourseIds.length === 0) {
            return {
              ...student.toObject(),
              chapterProgress: {
                totalChapters: 0,
                completedChapters: 0,
                progressPercentage: 0
              }
            };
          }
          
          const chapters = await Chapter.find({ course: { $in: enrolledCourseIds } });
          
          if (chapters.length === 0) {
            return {
              ...student.toObject(),
              chapterProgress: {
                totalChapters: 0,
                completedChapters: 0,
                progressPercentage: 0
              }
            };
          }

          // Get completed chapters for this student
          const completedProgress = await Progress.find({
            student: student._id,
            chapter: { $in: chapters.map(ch => ch._id) },
            isCompleted: true
          });

          const totalChapters = chapters.length;
          const completedChapters = completedProgress.length;
          const progressPercentage = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

          return {
            ...student.toObject(),
            chapterProgress: {
              totalChapters,
              completedChapters,
              progressPercentage
            }
          };
        } catch (error) {
          console.error(`Error calculating progress for student ${student._id}:`, error);
          return {
            ...student.toObject(),
            chapterProgress: {
              totalChapters: 0,
              completedChapters: 0,
              progressPercentage: 0
            }
          };
        }
      })
    );

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: {
        students: studentsWithProgress,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });
  } catch (error) {
    console.error('Get students error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching students'
    });
  }
});

// @desc    Toggle student status (activate/deactivate)
// @route   PUT /api/students/:id/toggle-status
// @access  Private/Admin
router.put('/:id/toggle-status', async (req, res) => {
  try {
    const student = await User.findById(req.params.id);
    
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    if (student.role !== 'student') {
      return res.status(400).json({
        success: false,
        message: 'User is not a student'
      });
    }

    // Toggle the status
    const newActive = !student.isActive;
    student.isActive = newActive;
    // When re-activating the account, reset device/IP history to avoid immediate re-block
    if (newActive) {
      student.devices = [];
      student.loginIps = [];
    }
    await student.save();

    res.json({
      success: true,
      message: `Student ${student.isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        id: student._id,
        name: student.name,
        email: student.email,
        isActive: student.isActive
      }
    });
  } catch (error) {
    console.error('Toggle student status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating student status'
    });
  }
});

// @desc    Update student status
// @route   PUT /api/students/:id/status
// @access  Private/Admin
router.put('/:id/status', async (req, res) => {
  try {
    const { isActive } = req.body;
    
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'isActive must be a boolean value'
      });
    }

    const student = await User.findById(req.params.id);
    
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    if (student.role !== 'student') {
      return res.status(400).json({
        success: false,
        message: 'User is not a student'
      });
    }

    student.isActive = isActive;
    // When re-activating explicitly, reset device/IP history
    if (isActive) {
      student.devices = [];
      student.loginIps = [];
    }
    await student.save();

    res.json({
      success: true,
      message: `Student ${isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        id: student._id,
        name: student.name,
        email: student.email,
        isActive: student.isActive
      }
    });
  } catch (error) {
    console.error('Update student status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating student status'
    });
  }
});

// @desc    Get student progress with courses and quiz results
// @route   GET /api/students/:id/progress
// @access  Private/Admin
router.get('/:id/progress', async (req, res) => {
  try {
    const student = await User.findById(req.params.id)
      .select('-password')
      .populate('enrolledCourses.course', 'title description')
      .populate('completedCourses.course', 'title');

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    if (student.role !== 'student') {
      return res.status(400).json({
        success: false,
        message: 'User is not a student'
      });
    }

    // Get all quiz results for this student with full details including answers
    const quizResults = await QuizResult.find({ student: student._id })
      .populate('quiz', 'title description passingScore maxAttempts')
      .populate('course', 'title')
      .populate('chapter', 'title')
      .sort({ completedAt: -1 });

    // Group quiz results by course
    const courseProgress = {};
    const enrolledCourseIds = student.enrolledCourses
      .filter(ec => ec.course && ec.course._id)
      .map(ec => ec.course._id.toString());

    student.enrolledCourses.forEach(enrollment => {
      if (enrollment.course && enrollment.course._id) {
        const courseId = enrollment.course._id.toString();
        courseProgress[courseId] = {
          course: enrollment.course,
          enrolledAt: enrollment.enrolledAt,
          progress: enrollment.progress || 0,
          quizResults: [],
          totalQuizzes: 0,
          attemptedQuizzes: 0,
          passedQuizzes: 0,
          averageScore: 0
        };
      }
    });

    // Process quiz results
    quizResults.forEach(result => {
      const courseId = result.course?._id?.toString();
      if (courseId && courseProgress[courseId]) {
        courseProgress[courseId].quizResults.push(result);
        courseProgress[courseId].attemptedQuizzes = new Set(
          courseProgress[courseId].quizResults.map(r => r.quiz?._id?.toString())
        ).size;
        if (result.passed) {
          courseProgress[courseId].passedQuizzes++;
        }
      }
    });

    // Calculate average scores per course
    Object.keys(courseProgress).forEach(courseId => {
      const course = courseProgress[courseId];
      if (course.quizResults.length > 0) {
        const totalScore = course.quizResults.reduce((sum, result) => sum + result.percentage, 0);
        course.averageScore = Math.round(totalScore / course.quizResults.length);
      }
    });

    // Get total quiz count per course
    for (const courseId of Object.keys(courseProgress)) {
      const totalQuizzes = await Quiz.countDocuments({ 
        course: courseId,
        isPublished: true 
      });
      courseProgress[courseId].totalQuizzes = totalQuizzes;
    }

    // Calculate overall statistics
    const totalQuizAttempts = quizResults.length;
    const totalPassedAttempts = quizResults.filter(r => r.passed).length;
    const overallAverageScore = totalQuizAttempts > 0
      ? Math.round(quizResults.reduce((sum, r) => sum + r.percentage, 0) / totalQuizAttempts)
      : 0;

    res.json({
      success: true,
      data: {
        student: {
          id: student._id,
          name: student.name,
          email: student.email,
          enrolledAt: student.createdAt,
          isActive: student.isActive
        },
        courses: Object.values(courseProgress),
        overallStats: {
          totalCourses: student.enrolledCourses.length,
          totalQuizAttempts,
          totalPassedAttempts,
          overallAverageScore,
          totalTimeSpent: quizResults.reduce((sum, r) => sum + (r.timeSpent || 0), 0)
        },
        allQuizResults: quizResults
      }
    });
  } catch (error) {
    console.error('Get student progress error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching student progress'
    });
  }
});

export default router;
