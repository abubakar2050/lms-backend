import express from 'express';
import Progress from '../models/Progress.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Get chapter completion status
router.get('/chapter/:chapterId/status', protect, async (req, res) => {
  try {
    console.log('Getting chapter status for chapter:', req.params.chapterId);
    
    const progress = await Progress.findOne({
      student: req.user.id,
      chapter: req.params.chapterId
    });

    const isCompleted = progress ? progress.isCompleted : false;
    
    console.log('Chapter status retrieved successfully');
    
    res.json({
      success: true,
      data: {
        isCompleted,
        completedAt: progress ? progress.completedAt : null
      }
    });
  } catch (error) {
    console.error('Error getting chapter status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get chapter status'
    });
  }
});

// Mark chapter as complete
router.post('/chapter/:chapterId/complete', protect, async (req, res) => {
  try {
    console.log('Marking chapter complete for chapter:', req.params.chapterId);
    
    const progress = await Progress.findOneAndUpdate(
      {
        student: req.user.id,
        chapter: req.params.chapterId
      },
      {
        student: req.user.id,
        chapter: req.params.chapterId,
        isCompleted: true,
        completedAt: new Date()
      },
      { upsert: true, new: true }
    );

    console.log('Chapter marked complete successfully');
    
    res.json({
      success: true,
      message: 'Chapter marked as complete',
      data: progress
    });
  } catch (error) {
    console.error('Error marking chapter complete:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to mark chapter as complete'
    });
  }
});

// Mark chapter as incomplete
router.post('/chapter/:chapterId/incomplete', protect, async (req, res) => {
  try {
    console.log('Marking chapter incomplete for chapter:', req.params.chapterId);
    
    const progress = await Progress.findOneAndUpdate(
      {
        student: req.user.id,
        chapter: req.params.chapterId
      },
      {
        student: req.user.id,
        chapter: req.params.chapterId,
        isCompleted: false,
        completedAt: null
      },
      { upsert: true, new: true }
    );

    console.log('Chapter marked incomplete successfully');
    
    res.json({
      success: true,
      message: 'Chapter marked as incomplete',
      data: progress
    });
  } catch (error) {
    console.error('Error marking chapter incomplete:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to mark chapter as incomplete'
    });
  }
});

// Get course progress
router.get('/course/:courseId', protect, async (req, res) => {
  try {
    console.log('Getting course progress for course:', req.params.courseId);
    
    // Get all chapters for this course
    const Chapter = (await import('../models/Chapter.js')).default;
    const chapters = await Chapter.find({ course: req.params.courseId });
    
    // Get progress for all chapters
    const progressData = await Progress.find({
      student: req.user.id,
      chapter: { $in: chapters.map(ch => ch._id) }
    });

    // Calculate progress
    const totalChapters = chapters.length;
    const completedChapters = progressData.filter(p => p.isCompleted).length;
    const progressPercentage = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

    console.log('Course progress calculated successfully');
    
    res.json({
      success: true,
      data: {
        courseId: req.params.courseId,
        totalChapters,
        completedChapters,
        progressPercentage,
        chapters: chapters.map(chapter => {
          const chapterProgress = progressData.find(p => p.chapter.toString() === chapter._id.toString());
          return {
            chapterId: chapter._id,
            title: chapter.title,
            isCompleted: chapterProgress ? chapterProgress.isCompleted : false,
            completedAt: chapterProgress ? chapterProgress.completedAt : null
          };
        })
      }
    });
  } catch (error) {
    console.error('Error getting course progress:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get course progress'
    });
  }
});

// Get all progress for user
router.get('/all', protect, async (req, res) => {
  try {
    console.log('Getting all progress for user');
    
    const progressData = await Progress.find({ student: req.user.id })
      .populate('chapter', 'title course')
      .populate({
        path: 'chapter',
        populate: {
          path: 'course',
          select: 'title'
        }
      });

    console.log('All progress data:', progressData.length, 'records');
    
    res.json({
      success: true,
      data: progressData
    });
  } catch (error) {
    console.error('Error getting all progress:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get progress data'
    });
  }
});

export default router;
