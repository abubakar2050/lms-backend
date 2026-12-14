import express from 'express';
import Part from '../models/Part.js';
import Course from '../models/Course.js';
import Topic from '../models/Topic.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Get parts for a course
// @route   GET /api/parts/course/:courseId
// @access  Private/Admin
router.get('/course/:courseId', async (req, res) => {
  try {
    const parts = await Part.find({ course: req.params.courseId })
      .sort({ order: 1 })
      .populate('topics');

    res.json({
      success: true,
      data: parts
    });
  } catch (error) {
    console.error('Get parts error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching parts'
    });
  }
});

// @desc    Get single part by ID (Admin)
// @route   GET /api/parts/:id
// @access  Private/Admin
router.get('/:id', async (req, res) => {
  try {
    const part = await Part.findById(req.params.id)
      .populate('course', 'title description')
      .populate({
        path: 'topics',
        select: 'title description order isPublished',
        options: { sort: { order: 1 } }
      });

    if (!part) {
      return res.status(404).json({
        success: false,
        message: 'Part not found'
      });
    }

    res.json({
      success: true,
      data: part
    });
  } catch (error) {
    console.error('Get part error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching part'
    });
  }
});

// @desc    Create part
// @route   POST /api/parts
// @access  Private/Admin
router.post('/', async (req, res) => {
  try {
    const { title, description, courseId } = req.body;

    // Verify course exists
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    // Get next order number
    const lastPart = await Part.findOne({ course: courseId })
      .sort({ order: -1 });
    const order = lastPart ? lastPart.order + 1 : 1;

    const part = await Part.create({
      title,
      description,
      course: courseId,
      order
    });

    // Add part to course
    await Course.findByIdAndUpdate(courseId, {
      $push: { parts: part._id }
    });

    res.status(201).json({
      success: true,
      message: 'Part created successfully',
      data: part
    });
  } catch (error) {
    console.error('Create part error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating part'
    });
  }
});

// @desc    Update part
// @route   PUT /api/parts/:id
// @access  Private/Admin
router.put('/:id', async (req, res) => {
  try {
    const part = await Part.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!part) {
      return res.status(404).json({
        success: false,
        message: 'Part not found'
      });
    }

    res.json({
      success: true,
      message: 'Part updated successfully',
      data: part
    });
  } catch (error) {
    console.error('Update part error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating part'
    });
  }
});

// @desc    Update part order
// @route   PUT /api/parts/:id/order
// @access  Private/Admin
router.put('/:id/order', async (req, res) => {
  try {
    const { newOrder } = req.body;
    const partId = req.params.id;

    const part = await Part.findById(partId);
    if (!part) {
      return res.status(404).json({
        success: false,
        message: 'Part not found'
      });
    }

    // Get all parts for the same course
    const courseParts = await Part.find({ course: part.course }).sort({ order: 1 });

    // Update the target part's order first
    part.order = newOrder;
    await part.save();

    // Then reorder all parts to ensure no duplicates
    const allParts = await Part.find({ course: part.course }).sort({ order: 1 });
    
    // Prepare bulk operations to reassign sequential orders
    const bulkOps = allParts.map((partItem, index) => ({
      updateOne: {
        filter: { _id: partItem._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update
    if (bulkOps.length > 0) {
      await Part.bulkWrite(bulkOps);
    }

    res.json({
      success: true,
      message: 'Part order updated successfully',
      data: part
    });
  } catch (error) {
    console.error('Update part order error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating part order'
    });
  }
});

// @desc    Delete part
// @route   DELETE /api/parts/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const part = await Part.findById(req.params.id);

    if (!part) {
      return res.status(404).json({
        success: false,
        message: 'Part not found'
      });
    }

    // Remove part from course
    await Course.findByIdAndUpdate(part.course, {
      $pull: { parts: part._id }
    });

    // Delete all topics in this part
    await Topic.deleteMany({ part: part._id });

    // Delete the part
    await Part.findByIdAndDelete(req.params.id);

    // Then update order of remaining parts to avoid duplicate key conflicts
    const remainingParts = await Part.find({ 
      course: part.course 
    }).sort({ order: 1 });

    // Prepare bulk operations for efficient updates
    const bulkOps = remainingParts.map((partItem, index) => ({
      updateOne: {
        filter: { _id: partItem._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update if there are operations to perform
    if (bulkOps.length > 0) {
      await Part.bulkWrite(bulkOps);
    }

    res.json({
      success: true,
      message: 'Part deleted successfully'
    });
  } catch (error) {
    console.error('Delete part error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting part'
    });
  }
});

export default router;
