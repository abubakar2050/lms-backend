import express from 'express';
import VideoProgress from '../models/VideoProgress.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// @desc    Get video progress for a student
// @route   GET /api/video-progress/:videoId
// @access  Protected
router.get('/:videoId', protect, async (req, res) => {
  try {
    const { videoId } = req.params;
    const studentId = req.user.id;

    console.log('Getting video progress for video:', videoId);

    const progress = await VideoProgress.findOne({
      student: studentId,
      video: videoId
    });

    if (!progress) {
      return res.json({
        success: true,
        data: {
          currentTime: 0,
          duration: 0,
          watchedPercentage: 0,
          isCompleted: false
        }
      });
    }

    res.json({
      success: true,
      data: {
        currentTime: progress.currentTime || 0,
        duration: progress.duration || 0,
        watchedPercentage: progress.watchedPercentage || 0,
        isCompleted: progress.isCompleted || false,
        lastWatchedAt: progress.lastWatchedAt
      }
    });
  } catch (error) {
    console.error('Error getting video progress:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get video progress'
    });
  }
});

// @desc    Update video progress
// @route   POST /api/video-progress/:videoId
// @access  Protected
router.post('/:videoId', protect, async (req, res) => {
  try {
    const { videoId } = req.params;
    const { currentTime, duration, courseId, chapterId } = req.body;
    const studentId = req.user.id;

    console.log('Updating video progress for video:', videoId);

    // Calculate watched percentage
    const watchedPercentage = duration > 0 ? Math.round((currentTime / duration) * 100) : 0;
    
    // Consider video completed if watched >= 90%
    const isCompleted = watchedPercentage >= 90;

    // First find existing progress to check completion status
    const existingProgress = await VideoProgress.findOne({
      student: studentId,
      video: videoId
    });

    // Determine completedAt timestamp
    let completedAt = null;
    if (isCompleted) {
      // If newly completed, set current time; otherwise keep existing time
      completedAt = existingProgress?.isCompleted ? existingProgress.completedAt : new Date();
    }

    const progress = await VideoProgress.findOneAndUpdate(
      {
        student: studentId,
        video: videoId
      },
      {
        student: studentId,
        video: videoId,
        course: courseId,
        chapter: chapterId,
        currentTime: Math.round(currentTime * 100) / 100, // Round to 2 decimal places
        duration: Math.round(duration * 100) / 100, // Round to 2 decimal places
        watchedPercentage,
        isCompleted,
        completedAt,
        lastWatchedAt: new Date()
      },
      { upsert: true, new: true }
    );

    console.log('Video progress updated successfully');

    res.json({
      success: true,
      message: 'Video progress updated',
      data: {
        currentTime: progress.currentTime,
        duration: progress.duration,
        watchedPercentage: progress.watchedPercentage,
        isCompleted: progress.isCompleted
      }
    });
  } catch (error) {
    console.error('Error updating video progress:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update video progress'
    });
  }
});

// @desc    Get all video progress for a chapter
// @route   GET /api/video-progress/chapter/:chapterId
// @access  Protected
router.get('/chapter/:chapterId', protect, async (req, res) => {
  try {
    const { chapterId } = req.params;
    const studentId = req.user.id;

    const progressList = await VideoProgress.find({
      student: studentId,
      chapter: chapterId
    }).populate('video', 'title duration');

    res.json({
      success: true,
      data: progressList
    });
  } catch (error) {
    console.error('Error getting chapter video progress:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get chapter video progress'
    });
  }
});

export default router;

