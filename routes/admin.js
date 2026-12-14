import express from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Chapter from '../models/Chapter.js';
import Video from '../models/Video.js';
import Quiz from '../models/Quiz.js';
import QuizResult from '../models/QuizResult.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Apply admin protection to all routes
router.use(protect);
router.use(adminOnly);

// @desc    Get admin dashboard stats
// @route   GET /api/admin/dashboard
// @access  Private/Admin
router.get('/dashboard', async (req, res) => {
  try {
    // Get counts
    const totalCourses = await Course.countDocuments();
    const totalStudents = await User.countDocuments({ role: 'student' });
    const activeStudents = await User.countDocuments({ 
      role: 'student', 
      isActive: true 
    });
    const totalChapters = await Chapter.countDocuments();

    // Get recent courses
    const recentCourses = await Course.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .select('title status enrolledStudents createdAt');

    // Get recent students
    const recentStudents = await User.find({ role: 'student' })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('name email createdAt isActive');

    // Get recent videos
    const recentVideos = await Video.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .select('title course chapter isPublished createdAt');

    // Get recent quiz results for activity
    const recentQuizResults = await QuizResult.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('quiz', 'title')
      .populate('student', 'name')
      .select('quiz student score createdAt');

    // Get video statistics
    const totalVideos = await Video.countDocuments();
    const publishedVideos = await Video.countDocuments({ isPublished: true });

    // Get quiz statistics
    const totalQuizzes = await Quiz.countDocuments();
    const quizAttempts = await QuizResult.countDocuments();

    res.json({
      success: true,
      data: {
        stats: {
          totalCourses,
          totalVideos,
          publishedVideos,
          totalStudents,
          activeStudents,
          totalQuizzes,
          quizAttempts,
          totalChapters
        },
        recentCourses: recentCourses.map(course => ({
          id: course._id,
          title: course.title,
          status: course.status,
          students: course.enrolledStudents.length,
          createdAt: course.createdAt
        })),
        recentStudents: recentStudents.map(student => ({
          id: student._id,
          name: student.name,
          email: student.email,
          isActive: student.isActive,
          joinedAt: student.createdAt
        })),
        recentVideos: recentVideos.map(video => ({
          id: video._id,
          title: video.title,
          course: video.course?.title || 'Unknown Course',
          chapter: video.chapter?.title || 'Unknown Chapter',
          isPublished: video.isPublished,
          createdAt: video.createdAt
        })),
        recentActivity: recentQuizResults.map(result => ({
          id: result._id,
          action: `${result.student?.name || 'Student'} completed quiz "${result.quiz?.title || 'Unknown Quiz'}" with score ${result.score}%`,
          time: result.createdAt
        }))
      }
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard stats'
    });
  }
});

// @desc    Get all users with filters
// @route   GET /api/admin/users
// @access  Private/Admin
router.get('/users', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      role, 
      status, 
      search 
    } = req.query;

    // Build query
    const query = {};
    
    if (role) query.role = role;
    if (status === 'active') query.isActive = true;
    if (status === 'inactive') query.isActive = false;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    // Execute query with pagination
    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching users'
    });
  }
});

// @desc    Update user status
// @route   PUT /api/admin/users/:id/status
// @access  Private/Admin
router.put('/users/:id/status', async (req, res) => {
  try {
    const { isActive } = req.body;
    
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isActive },
      { new: true, runValidators: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: `User ${isActive ? 'activated' : 'deactivated'} successfully`,
      data: user
    });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating user status'
    });
  }
});

// @desc    Delete user
// @route   DELETE /api/admin/users/:id
// @access  Private/Admin
router.delete('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Prevent admin from deleting themselves
    if (user._id.toString() === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete your own account'
      });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting user'
    });
  }
});

// @desc    Create admin user
// @route   POST /api/admin/create-admin
// @access  Private/Admin
router.post('/create-admin', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      });
    }

    // Create admin user
    const admin = await User.create({
      name,
      email,
      password,
      role: 'admin'
    });

    res.status(201).json({
      success: true,
      message: 'Admin user created successfully',
      data: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role
      }
    });
  } catch (error) {
    console.error('Create admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating admin user'
    });
  }
});

// Generate JWT Token helper
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '7d'
  });
};

// @desc    Admin impersonate user (login as user)
// @route   POST /api/admin/impersonate/:userId
// @access  Private/Admin
router.post('/impersonate/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user.id;

    // Get target user
    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Don't allow impersonating other admins
    if (targetUser.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Cannot impersonate admin users'
      });
    }

    // Generate token for target user
    const token = generateToken(targetUser._id);

    // Get admin info for switching back
    const admin = await User.findById(adminId).select('name email');

    res.json({
      success: true,
      message: `Now logged in as ${targetUser.name}`,
      token,
      user: {
        id: targetUser._id,
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
        isActive: targetUser.isActive
      },
      adminInfo: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        adminToken: generateToken(adminId) // Store admin token for switching back
      }
    });
  } catch (error) {
    console.error('Impersonate error:', error);
    res.status(500).json({
      success: false,
      message: 'Error impersonating user'
    });
  }
});

export default router;
