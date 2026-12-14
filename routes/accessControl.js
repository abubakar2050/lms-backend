import express from 'express';
import AccessControl from '../models/AccessControl.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Topic from '../models/Topic.js';
import Part from '../models/Part.js';
import Chapter from '../models/Chapter.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// ==========================================
// STUDENT FACING ROUTES (Must be before adminOnly middleware)
// ==========================================

// @desc    Get my access control for a course (Student facing)
// @route   GET /api/access-control/my-permissions/:courseId
// @access  Private
router.get('/my-permissions/:courseId', protect, async (req, res) => {
    try {
        const { courseId } = req.params;
        const studentId = req.user._id;

        const accessControl = await AccessControl.findOne({
            student: studentId,
            course: courseId
        }).select('restrictedTopics restrictedParts restrictedChapters expiresAt');

        if (!accessControl) {
            return res.json({
                success: true,
                data: null,
                message: 'No restrictions found'
            });
        }

        // Check expiry
        if (accessControl.hasExpired()) {
            // If expired, restrictions are no longer active
            return res.json({
                success: true,
                data: null,
                message: 'Restrictions expired'
            });
        }

        res.json({
            success: true,
            data: accessControl
        });
    } catch (error) {
        console.error('Get my permissions error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching permissions',
            error: error.message
        });
    }
});

// @desc    Check if student has access to specific content
// @route   POST /api/access-control/check-access
// @access  Private
router.post('/check-access', protect, async (req, res) => {
    try {
        const { courseId, contentType, contentId } = req.body;
        const studentId = req.user._id;

        // Find access control for this student and course
        const accessControl = await AccessControl.findOne({
            student: studentId,
            course: courseId
        });

        // If no access control exists, student has FULL access (restriction-based)
        if (!accessControl) {
            return res.json({
                success: true,
                hasAccess: true,
                message: 'No restrictions found - full access granted'
            });
        }

        // Check if access has expired
        if (accessControl.hasExpired()) {
            return res.json({
                success: true,
                hasAccess: true,
                message: 'Access restrictions have expired - full access restored'
            });
        }

        // Check if content is restricted
        const isRestricted = accessControl.isRestricted(contentType, contentId);

        res.json({
            success: true,
            hasAccess: !isRestricted,
            isRestricted
        });
    } catch (error) {
        console.error('Check access error:', error);
        res.status(500).json({
            success: false,
            message: 'Error checking access',
            error: error.message
        });
    }
});

// ==========================================
// ADMIN DROPDOWN HELPERS (Also before generic middleware if using specific middlewares)
// ==========================================

// @desc    Get all students (for dropdown)
// @route   GET /api/access-control/students
// @access  Private/Admin
router.get('/students', protect, adminOnly, async (req, res) => {
    try {
        const students = await User.find({ role: 'student', isActive: true })
            .select('name email enrolledCourses')
            .populate('enrolledCourses.course', 'title')
            .sort({ name: 1 });

        console.log('📊 Found students:', students.length);

        res.json({
            success: true,
            data: students
        });
    } catch (error) {
        console.error('Get students error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching students',
            error: error.message
        });
    }
});

// @desc    Get all courses (for dropdown)
// @route   GET /api/access-control/courses
// @access  Private/Admin
router.get('/courses', protect, adminOnly, async (req, res) => {
    try {
        const courses = await Course.find({ status: 'Published' })
            .select('title category')
            .sort({ title: 1 });

        console.log('📚 Found courses:', courses.length);

        res.json({
            success: true,
            data: courses
        });
    } catch (error) {
        console.error('Get courses error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching courses',
            error: error.message
        });
    }
});

// @desc    Get course structure for access control (topics, parts, chapters)
// @route   GET /api/access-control/course-structure/:courseId
// @access  Private/Admin
router.get('/course-structure/:courseId', protect, adminOnly, async (req, res) => {
    try {
        const { courseId } = req.params;

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Get all parts for the course
        const parts = await Part.find({ course: courseId })
            .sort({ order: 1 })
            .select('title order');

        // Get all topics for the course
        const topics = await Topic.find({ course: courseId })
            .populate('part', 'title')
            .sort({ order: 1 })
            .select('title order part');

        // Get all chapters for the course
        const chapters = await Chapter.find({ course: courseId })
            .populate('topic', 'title')
            .populate('part', 'title')
            .sort({ order: 1 })
            .select('title order topic part');

        res.json({
            success: true,
            data: {
                course: {
                    _id: course._id,
                    title: course.title
                },
                parts,
                topics,
                chapters
            }
        });
    } catch (error) {
        console.error('Get course structure error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching course structure',
            error: error.message
        });
    }
});

// ==========================================
// ADMIN CRUD ROUTES
// ==========================================

// All other routes require authentication and admin privileges
router.use(protect);
router.use(adminOnly);

// @desc    Get all access controls
// @route   GET /api/access-control
// @access  Private/Admin
router.get('/', async (req, res) => {
    try {
        const { courseId, studentId } = req.query;

        let query = {};
        if (courseId) query.course = courseId;
        if (studentId) query.student = studentId;

        const accessControls = await AccessControl.find(query)
            .populate('student', 'name email')
            .populate('course', 'title')
            .populate('restrictedTopics', 'title')
            .populate('restrictedParts', 'title')
            .populate('restrictedChapters', 'title')
            .populate('createdBy', 'name')
            .sort({ createdAt: -1 });

        res.json({
            success: true,
            data: accessControls
        });
    } catch (error) {
        console.error('Get access controls error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching access controls',
            error: error.message
        });
    }
});

// @desc    Get access control for a specific student and course
// @route   GET /api/access-control/:studentId/:courseId
// @access  Private/Admin
router.get('/:studentId/:courseId', async (req, res) => {
    try {
        const { studentId, courseId } = req.params;

        const accessControl = await AccessControl.findOne({
            student: studentId,
            course: courseId
        })
            .populate('student', 'name email')
            .populate('course', 'title')
            .populate('restrictedTopics', 'title')
            .populate('restrictedParts', 'title')
            .populate('restrictedChapters', 'title')
            .populate('createdBy', 'name');

        if (!accessControl) {
            return res.json({
                success: true,
                data: null,
                message: 'No access restrictions found for this student and course'
            });
        }

        res.json({
            success: true,
            data: accessControl
        });
    } catch (error) {
        console.error('Get access control error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching access control',
            error: error.message
        });
    }
});

// @desc    Create or update access control
// @route   POST /api/access-control
// @access  Private/Admin
router.post('/', async (req, res) => {
    try {
        const {
            studentId,
            courseId,
            restrictedTopics,
            restrictedParts,
            restrictedChapters,
            expiresAt,
            notes
        } = req.body;

        // Validate required fields
        if (!studentId || !courseId) {
            return res.status(400).json({
                success: false,
                message: 'Student ID and Course ID are required'
            });
        }

        // Verify student exists and is a student
        const student = await User.findById(studentId);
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

        // Verify course exists
        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({
                success: false,
                message: 'Course not found'
            });
        }

        // Check if student is enrolled in the course
        const isEnrolled = student.enrolledCourses.some(
            enrollment => enrollment.course.toString() === courseId
        );

        if (!isEnrolled) {
            return res.status(400).json({
                success: false,
                message: 'Student is not enrolled in this course'
            });
        }

        // Create or update access control
        const accessControl = await AccessControl.findOneAndUpdate(
            { student: studentId, course: courseId },
            {
                restrictedTopics: restrictedTopics || [],
                restrictedParts: restrictedParts || [],
                restrictedChapters: restrictedChapters || [],
                expiresAt: expiresAt || null,
                notes: notes || '',
                createdBy: req.user._id
            },
            {
                new: true,
                upsert: true,
                runValidators: true
            }
        )
            .populate('student', 'name email')
            .populate('course', 'title')
            .populate('restrictedTopics', 'title')
            .populate('restrictedParts', 'title')
            .populate('restrictedChapters', 'title');

        res.status(201).json({
            success: true,
            message: 'Access control updated successfully',
            data: accessControl
        });
    } catch (error) {
        console.error('Create/Update access control error:', error);
        res.status(500).json({
            success: false,
            message: 'Error creating/updating access control',
            error: error.message
        });
    }
});

// @desc    Delete access control
// @route   DELETE /api/access-control/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
    try {
        const accessControl = await AccessControl.findByIdAndDelete(req.params.id);

        if (!accessControl) {
            return res.status(404).json({
                success: false,
                message: 'Access control not found'
            });
        }

        res.json({
            success: true,
            message: 'Access control deleted successfully'
        });
    } catch (error) {
        console.error('Delete access control error:', error);
        res.status(500).json({
            success: false,
            message: 'Error deleting access control',
            error: error.message
        });
    }
});

export default router;
