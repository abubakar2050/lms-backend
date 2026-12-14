import express from 'express';
import Topic from '../models/Topic.js';
import Part from '../models/Part.js';
import Course from '../models/Course.js';
import Chapter from '../models/Chapter.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Get topics for a part
// @route   GET /api/topics/part/:partId
// @access  Private/Admin
router.get('/part/:partId', async (req, res) => {
  try {
    const topics = await Topic.find({ part: req.params.partId })
      .sort({ order: 1 })
      .populate('chapters');

    res.json({
      success: true,
      data: topics
    });
  } catch (error) {
    console.error('Get topics error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching topics'
    });
  }
});

// @desc    Get single topic by ID (Admin)
// @route   GET /api/topics/:id
// @access  Private/Admin
router.get('/:id', async (req, res) => {
  try {
    const topic = await Topic.findById(req.params.id)
      .populate('course', 'title description')
      .populate('part', 'title description')
      .populate({
        path: 'chapters',
        select: 'title description order isPublished',
        options: { sort: { order: 1 } }
      });

    if (!topic) {
      return res.status(404).json({
        success: false,
        message: 'Topic not found'
      });
    }

    res.json({
      success: true,
      data: topic
    });
  } catch (error) {
    console.error('Get topic error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching topic'
    });
  }
});

// @desc    Create topic
// @route   POST /api/topics
// @access  Private/Admin
router.post('/', async (req, res) => {
  try {
    const { title, description, courseId, partId } = req.body;

    // Verify course exists
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    // Verify part exists and belongs to course
    const part = await Part.findById(partId);
    if (!part) {
      return res.status(404).json({
        success: false,
        message: 'Part not found'
      });
    }

    if (part.course.toString() !== courseId) {
      return res.status(400).json({
        success: false,
        message: 'Part does not belong to the selected course'
      });
    }

    // Get next order number
    const lastTopic = await Topic.findOne({ part: partId })
      .sort({ order: -1 });
    const order = lastTopic ? lastTopic.order + 1 : 1;

    const topic = await Topic.create({
      title,
      description,
      course: courseId,
      part: partId,
      order
    });

    // Add topic to part
    await Part.findByIdAndUpdate(partId, {
      $push: { topics: topic._id }
    });

    res.status(201).json({
      success: true,
      message: 'Topic created successfully',
      data: topic
    });
  } catch (error) {
    console.error('Create topic error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating topic'
    });
  }
});

// @desc    Update topic
// @route   PUT /api/topics/:id
// @access  Private/Admin
router.put('/:id', async (req, res) => {
  try {
    const topic = await Topic.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!topic) {
      return res.status(404).json({
        success: false,
        message: 'Topic not found'
      });
    }

    res.json({
      success: true,
      message: 'Topic updated successfully',
      data: topic
    });
  } catch (error) {
    console.error('Update topic error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating topic'
    });
  }
});

// @desc    Update topic order
// @route   PUT /api/topics/:id/order
// @access  Private/Admin
router.put('/:id/order', async (req, res) => {
  try {
    const { newOrder } = req.body;
    const topicId = req.params.id;

    const topic = await Topic.findById(topicId);
    if (!topic) {
      return res.status(404).json({
        success: false,
        message: 'Topic not found'
      });
    }

    // Get all topics for the same part
    const partTopics = await Topic.find({ part: topic.part }).sort({ order: 1 });

    // Update the target topic's order first
    topic.order = newOrder;
    await topic.save();

    // Then reorder all topics to ensure no duplicates
    const allTopics = await Topic.find({ part: topic.part }).sort({ order: 1 });
    
    // Prepare bulk operations to reassign sequential orders
    const bulkOps = allTopics.map((topicItem, index) => ({
      updateOne: {
        filter: { _id: topicItem._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update
    if (bulkOps.length > 0) {
      await Topic.bulkWrite(bulkOps);
    }

    res.json({
      success: true,
      message: 'Topic order updated successfully',
      data: topic
    });
  } catch (error) {
    console.error('Update topic order error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating topic order'
    });
  }
});

// @desc    Delete topic
// @route   DELETE /api/topics/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const topic = await Topic.findById(req.params.id);

    if (!topic) {
      return res.status(404).json({
        success: false,
        message: 'Topic not found'
      });
    }

    // Remove topic from part
    await Part.findByIdAndUpdate(topic.part, {
      $pull: { topics: topic._id }
    });

    // Delete all chapters in this topic
    await Chapter.deleteMany({ topic: topic._id });

    // Delete the topic
    await Topic.findByIdAndDelete(req.params.id);

    // Then update order of remaining topics to avoid duplicate key conflicts
    const remainingTopics = await Topic.find({ 
      part: topic.part 
    }).sort({ order: 1 });

    // Prepare bulk operations for efficient updates
    const bulkOps = remainingTopics.map((topicItem, index) => ({
      updateOne: {
        filter: { _id: topicItem._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update if there are operations to perform
    if (bulkOps.length > 0) {
      await Topic.bulkWrite(bulkOps);
    }

    res.json({
      success: true,
      message: 'Topic deleted successfully'
    });
  } catch (error) {
    console.error('Delete topic error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting topic'
    });
  }
});

export default router;
