import express from 'express';
import AccessGrant from '../models/AccessGrant.js';
import Course from '../models/Course.js';
import Chapter from '../models/Chapter.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Get user's own grants (available to all authenticated users for their own grants)
router.get('/my', protect, async (req, res) => {
  try {
    const { course } = req.query;
    const filter = { user: req.user.id };
    if (course) filter.course = course;
    
    const grants = await AccessGrant.find(filter)
      .populate('course', 'title')
      .populate('part', 'title')
      .populate('topic', 'title')
      .populate('chapter', 'title')
      .sort({ createdAt: -1 });
    
    res.json({ success: true, data: grants });
  } catch (error) {
    console.error('Get my grants error:', error);
    res.status(500).json({ success: false, message: 'Error fetching grants' });
  }
});

// Access check (available to all authenticated users)
router.get('/check', protect, async (req, res) => {
  try {
    const { courseId, partId, topicId, chapterId, userId } = req.query;
    
    // Always use authenticated user's ID (don't trust userId from query for security)
    const user = req.user.id;
    
    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: 'User not authenticated' 
      });
    }

    if (!courseId) {
      return res.status(400).json({ 
        success: false, 
        message: 'courseId is required' 
      });
    }

    let context = { courseId, partId, topicId, chapterId };
    if (chapterId && (!courseId || !partId || !topicId)) {
      const chapter = await Chapter.findById(chapterId).select('course part topic');
      if (chapter) {
        context.courseId = chapter.course?.toString();
        context.partId = chapter.part?.toString();
        context.topicId = chapter.topic?.toString();
      }
    }

    const now = new Date();
    const grants = await AccessGrant.find({ 
      user, 
      course: context.courseId,
      $or: [
        { level: 'course' },
        { level: 'part', part: context.partId },
        { level: 'topic', topic: context.topicId },
        { level: 'chapter', chapter: context.chapterId },
      ]
    });

    const allowed = grants.some(g => !g.expiresAt || g.expiresAt > now);
    res.json({ success: true, data: { allowed } });
  } catch (error) {
    console.error('Check access error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error checking access',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Admin routes
router.use(protect);
router.use(adminOnly);

// Create grant
router.post('/', async (req, res) => {
  try {
    const { user, course, part, topic, chapter, level, expiresAt } = req.body;
    if (!user || !course || !level) {
      return res.status(400).json({ success: false, message: 'user, course and level are required' });
    }
    const grant = await AccessGrant.create({
      user,
      course,
      part: part || null,
      topic: topic || null,
      chapter: chapter || null,
      level,
      expiresAt: expiresAt || null,
      createdBy: req.user.id
    });

    res.status(201).json({ success: true, data: grant });
  } catch (error) {
    console.error('Create grant error:', error);
    res.status(500).json({ success: false, message: 'Error creating grant' });
  }
});

// List grants
router.get('/', async (req, res) => {
  try {
    const { user, course } = req.query;
    const filter = {};
    if (user) filter.user = user;
    if (course) filter.course = course;
    const grants = await AccessGrant.find(filter)
      .populate('user', 'name email')
      .populate('course', 'title')
      .populate('part', 'title')
      .populate('topic', 'title')
      .populate('chapter', 'title')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: grants });
  } catch (error) {
    console.error('List grants error:', error);
    res.status(500).json({ success: false, message: 'Error fetching grants' });
  }
});

// Delete grant
router.delete('/:id', async (req, res) => {
  try {
    await AccessGrant.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Grant deleted' });
  } catch (error) {
    console.error('Delete grant error:', error);
    res.status(500).json({ success: false, message: 'Error deleting grant' });
  }
});

export default router;


