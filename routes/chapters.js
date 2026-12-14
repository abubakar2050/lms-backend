import express from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import Chapter from '../models/Chapter.js';
import Course from '../models/Course.js';
import Part from '../models/Part.js';
import Topic from '../models/Topic.js';
import User from '../models/User.js';
import { protect, adminOnly, authorize } from '../middleware/auth.js';

const router = express.Router();

// Configure multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit for PDFs
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed!'), false);
    }
  },
});

// Configure AWS S3
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'eu-north-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Get chapters for a course
// @route   GET /api/chapters/course/:courseId
// @access  Private/Admin
router.get('/course/:courseId', async (req, res) => {
  try {
    const chapters = await Chapter.find({ course: req.params.courseId })
      .sort({ order: 1 })
      .populate('videos quizzes');

    res.json({
      success: true,
      data: chapters
    });
  } catch (error) {
    console.error('Get chapters error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapters'
    });
  }
});

// @desc    Get chapters for a topic
// @route   GET /api/chapters/topic/:topicId
// @access  Private/Admin
router.get('/topic/:topicId', async (req, res) => {
  try {
    const chapters = await Chapter.find({ topic: req.params.topicId })
      .sort({ order: 1 })
      .populate('videos quizzes');

    res.json({
      success: true,
      data: chapters
    });
  } catch (error) {
    console.error('Get chapters by topic error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapters'
    });
  }
});

// @desc    Get single chapter by ID (Admin)
// @route   GET /api/chapters/:id
// @access  Private/Admin
router.get('/:id', async (req, res) => {
  try {
    const chapter = await Chapter.findById(req.params.id)
      .populate('course', 'title description')
      .populate({
        path: 'videos',
        select: 'title description duration order isPublished cloudinaryUrl videoUrl thumbnailUrl uploadedBy'
      })
      .populate({
        path: 'quizzes',
        select: 'title description timeLimit passingScore maxAttempts order isPublished createdBy questions'
      });

    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    res.json({
      success: true,
      data: chapter
    });
  } catch (error) {
    console.error('Get chapter error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapter'
    });
  }
});

// @desc    Create chapter
// @route   POST /api/chapters
// @access  Private/Admin
router.post('/', async (req, res) => {
  try {
    const { title, description, courseId, partId, topicId } = req.body;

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

    // Verify topic exists and belongs to part
    const topic = await Topic.findById(topicId);
    if (!topic) {
      return res.status(404).json({
        success: false,
        message: 'Topic not found'
      });
    }

    if (topic.part.toString() !== partId) {
      return res.status(400).json({
        success: false,
        message: 'Topic does not belong to the selected part'
      });
    }

    // Get next order number. Prefer topic-scope ordering, but also ensure it doesn't conflict
    // with any existing course+order unique index by taking the max across both scopes.
    const lastByTopic = await Chapter.findOne({ topic: topicId }).sort({ order: -1 });
    const nextByTopic = lastByTopic ? lastByTopic.order + 1 : 1;

    const lastByCourse = await Chapter.findOne({ course: courseId }).sort({ order: -1 });
    const nextByCourse = lastByCourse ? lastByCourse.order + 1 : 1;

    const order = Math.max(nextByTopic, nextByCourse);

    const chapter = await Chapter.create({
      title,
      description,
      course: courseId,
      part: partId,
      topic: topicId,
      order
    });

    // Add chapter to topic
    await Topic.findByIdAndUpdate(topicId, {
      $push: { chapters: chapter._id }
    });

    res.status(201).json({
      success: true,
      message: 'Chapter created successfully',
      data: chapter
    });
  } catch (error) {
    console.error('Create chapter error:', error);
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate chapter order detected. Please try again.'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Error creating chapter'
    });
  }
});

// @desc    Update chapter
// @route   PUT /api/chapters/:id
// @access  Private/Admin
router.put('/:id', async (req, res) => {
  try {
    const chapter = await Chapter.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    res.json({
      success: true,
      message: 'Chapter updated successfully',
      data: chapter
    });
  } catch (error) {
    console.error('Update chapter error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating chapter'
    });
  }
});

// @desc    Update chapter order
// @route   PUT /api/chapters/:id/order
// @access  Private/Admin
router.put('/:id/order', async (req, res) => {
  try {
    const { newOrder } = req.body;
    const chapterId = req.params.id;

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    const oldOrder = chapter.order;

    // Get all chapters for the same course
    const courseChapters = await Chapter.find({ course: chapter.course }).sort({ order: 1 });

    // Update the target chapter's order first
    chapter.order = newOrder;
    await chapter.save();

    // Then reorder all chapters to ensure no duplicates
    const allChapters = await Chapter.find({ course: chapter.course }).sort({ order: 1 });

    // Prepare bulk operations to reassign sequential orders
    const bulkOps = allChapters.map((chap, index) => ({
      updateOne: {
        filter: { _id: chap._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update
    if (bulkOps.length > 0) {
      await Chapter.bulkWrite(bulkOps);
    }

    res.json({
      success: true,
      message: 'Chapter order updated successfully',
      data: chapter
    });
  } catch (error) {
    console.error('Update chapter order error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating chapter order'
    });
  }
});

// @desc    Delete chapter
// @route   DELETE /api/chapters/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const chapter = await Chapter.findById(req.params.id);

    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Remove chapter from topic
    await Topic.findByIdAndUpdate(chapter.topic, {
      $pull: { chapters: chapter._id }
    });

    // Delete the chapter first
    await Chapter.findByIdAndDelete(req.params.id);

    // Then update order of remaining chapters to avoid duplicate key conflicts
    // IMPORTANT: Because there is a unique index on (course, order), we must reindex
    // across the entire course, not just within a topic.
    const remainingChapters = await Chapter.find({
      course: chapter.course
    }).sort({ order: 1, createdAt: 1 });

    // Prepare bulk operations for efficient updates
    const bulkOps = remainingChapters.map((chap, index) => ({
      updateOne: {
        filter: { _id: chap._id },
        update: { order: index + 1 }
      }
    }));

    // Execute bulk update if there are operations to perform
    if (bulkOps.length > 0) {
      try {
        await Chapter.bulkWrite(bulkOps);
      } catch (err) {
        if (err?.code === 11000) {
          return res.status(409).json({ success: false, message: 'Duplicate chapter order detected while reindexing. Please retry.' });
        }
        throw err;
      }
    }

    res.json({
      success: true,
      message: 'Chapter deleted successfully'
    });
  } catch (error) {
    console.error('Delete chapter error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting chapter'
    });
  }
});

// @desc    Add PDF to chapter (after AWS upload)
// @route   POST /api/chapters/add-pdf
// @access  Private (Admin)
router.post('/add-pdf', async (req, res) => {
  try {
    const { chapterId, title, url, fileName, fileSize, publicId } = req.body;

    // Validate required fields
    if (!chapterId || !title || !url || !fileName || !fileSize) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: chapterId, title, url, fileName, fileSize'
      });
    }

    // Find the chapter
    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Create PDF object
    const pdfData = {
      title,
      url,
      fileName,
      fileSize: parseInt(fileSize),
      uploadedAt: new Date()
    };

    // Add PDF to chapter
    chapter.pdfFiles.push(pdfData);
    await chapter.save();

    console.log('PDF added to chapter:', {
      chapterId,
      title,
      fileName,
      fileSize: pdfData.fileSize
    });

    res.status(201).json({
      success: true,
      message: 'PDF added to chapter successfully',
      data: {
        chapterId: chapter._id,
        pdf: pdfData,
        totalPdfs: chapter.pdfFiles.length
      }
    });

  } catch (error) {
    console.error('Error adding PDF to chapter:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add PDF to chapter',
      error: error.message
    });
  }
});

// @desc    Upload PDF and add to chapter (combined endpoint)
// @route   POST /api/chapters/upload-pdf
// @access  Private (Admin)
router.post('/upload-pdf', upload.single('pdf'), async (req, res) => {
  try {
    const { chapterId, title } = req.body;
    const file = req.file;

    // Validate required fields
    if (!chapterId || !title || !file) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: chapterId, title, and pdf file'
      });
    }

    // Find the chapter
    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Upload to S3
    const bucketName = process.env.AWS_S3_BUCKET_NAME || 'rahmafit-storage';
    const timestamp = Date.now();
    const fileName = `pdfs/${timestamp}-${file.originalname.replace(/\s+/g, '-')}`;

    const uploadParams = {
      Bucket: bucketName,
      Key: fileName,
      Body: file.buffer,
      ContentType: file.mimetype
    };

    const command = new PutObjectCommand(uploadParams);
    await s3Client.send(command);

    // Construct the S3 URL
    const url = `https://${bucketName}.s3.${process.env.AWS_REGION || 'eu-north-1'}.amazonaws.com/${fileName}`;

    // Create PDF object
    const pdfData = {
      title,
      url,
      fileName: file.originalname,
      fileSize: file.size,
      uploadedAt: new Date()
    };

    // Add PDF to chapter
    chapter.pdfFiles.push(pdfData);
    await chapter.save();

    console.log('PDF uploaded and added to chapter:', {
      chapterId,
      title,
      fileName: file.originalname,
      fileSize: file.size,
      url
    });

    res.status(201).json({
      success: true,
      message: 'PDF uploaded and added to chapter successfully',
      data: {
        chapterId: chapter._id,
        pdf: pdfData,
        totalPdfs: chapter.pdfFiles.length
      }
    });

  } catch (error) {
    console.error('Error uploading PDF:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload PDF',
      error: error.message
    });
  }
});

// @desc    Delete PDF from chapter
// @route   DELETE /api/chapters/:chapterId/pdfs/:pdfId
// @access  Private (Admin)
router.delete('/:chapterId/pdfs/:pdfId', async (req, res) => {
  try {
    const { chapterId, pdfId } = req.params;

    // Find the chapter
    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Find and remove the PDF
    const pdfIndex = chapter.pdfFiles.findIndex(pdf => pdf._id.toString() === pdfId);
    if (pdfIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'PDF not found in chapter'
      });
    }

    // Remove PDF from chapter
    chapter.pdfFiles.splice(pdfIndex, 1);
    await chapter.save();

    res.json({
      success: true,
      message: 'PDF deleted from chapter successfully',
      data: {
        chapterId: chapter._id,
        totalPdfs: chapter.pdfFiles.length
      }
    });

  } catch (error) {
    console.error('Error deleting PDF from chapter:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete PDF from chapter',
      error: error.message
    });
  }
});

export default router;
