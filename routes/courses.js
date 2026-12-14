import express from 'express';
import { body, validationResult } from 'express-validator';
import multer from 'multer';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import { v2 as cloudinary } from 'cloudinary';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import Course from '../models/Course.js';
import Category from '../models/Category.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || "dy4ghtgca",
  api_key: process.env.CLOUDINARY_API_KEY || "633252666196879",
  api_secret: process.env.CLOUDINARY_API_SECRET || "-Nysl561IYGLtc3KDkWu5xmWJ-w",
});

// Configure Cloudinary storage for thumbnails
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'student-lms/thumbnails',
    allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    transformation: [
      { width: 400, height: 300, crop: 'fill' },
      { quality: 'auto' }
    ],
    public_id: (req, file) => {
      const timestamp = Date.now();
      const originalName = file.originalname.split('.')[0];
      return `course_${timestamp}_${originalName}`;
    },
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    // Check file type
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  },
});


// Custom validation for category
const validateCategory = async (value) => {
  try {
    console.log('🔍 Validating category:', value);
    const category = await Category.findOne({ name: value, isActive: true });
    console.log('📋 Category found:', category ? category.name : 'None');
    if (!category) {
      console.log('❌ Category validation failed - category not found or inactive');
      throw new Error('Invalid category');
    }
    console.log('✅ Category validation passed');
    return true;
  } catch (error) {
    console.log('❌ Category validation error:', error.message);
    throw new Error('Invalid category');
  }
};

// Multer error handling middleware
const handleMulterError = (err, req, res, next) => {
  console.log('🔍 Multer error handler triggered');
  console.error('❌ Multer error:', err);

  if (err instanceof multer.MulterError) {
    console.log('❌ MulterError type:', err.code);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File too large. Maximum size is 5MB.'
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: 'Unexpected field name. Use "thumbnail" as field name.'
      });
    }
  }

  if (err.message === 'Only image files are allowed!') {
    return res.status(400).json({
      success: false,
      message: 'Only image files are allowed!'
    });
  }

  // Pass other errors to the next error handler
  next(err);
};

// @desc    Get all courses
// @route   GET /api/courses
// @access  Public
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 1000,
      category,
      status = 'Published',
      search,
      level
    } = req.query;

    // Build query
    const query = {};

    // Only filter by status if it's not 'all'
    if (status && status !== 'all') {
      query.status = status;
    }

    if (category && category !== 'all') query.category = category;
    if (level) query.level = level;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { instructor: { $regex: search, $options: 'i' } }
      ];
    }

    const courses = await Course.find(query)
      .populate('parts', 'title order')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Course.countDocuments(query);

    res.json({
      success: true,
      data: {
        courses,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });
  } catch (error) {
    console.error('Get courses error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching courses'
    });
  }
});

// @desc    Get single course
// @route   GET /api/courses/:id
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id)
      .populate({
        path: 'parts',
        select: 'title description order topics',
        options: { sort: { order: 1 } },
        populate: {
          path: 'topics',
          select: 'title description order chapters',
          options: { sort: { order: 1 } },
          populate: {
            path: 'chapters',
            select: 'title description order videos quizzes pdfFiles',
            options: { sort: { order: 1 } },
            populate: [
              {
                path: 'videos',
                select: 'title description duration order cloudinaryUrl videoUrl thumbnailUrl'
              },
              {
                path: 'quizzes',
                select: 'title description timeLimit passingScore questions'
              }
            ]
          }
        }
      });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    res.json({
      success: true,
      data: course
    });
  } catch (error) {
    console.error('Get course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching course'
    });
  }
});

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Create course
// @route   POST /api/courses
// @access  Private/Admin
router.post('/', [
  body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title is required and must be less than 100 characters'),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 1000 }).withMessage('Description must be less than 1000 characters'),
  body('category').custom(validateCategory).withMessage('Invalid category'),
  body('instructor').optional({ checkFalsy: true }).trim().isLength({ max: 100 }).withMessage('Instructor name must be less than 100 characters'),
  body('price').isNumeric().isFloat({ min: 0 }).withMessage('Price must be a positive number')
], async (req, res) => {
  try {
    console.log('🔧 Course creation request received');
    console.log('📋 Request body:', req.body);

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('❌ Validation errors:', errors.array());
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const course = await Course.create(req.body);

    res.status(201).json({
      success: true,
      message: 'Course created successfully',
      data: course
    });
  } catch (error) {
    console.error('Create course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating course'
    });
  }
});

// @desc    Update course
// @route   PUT /api/courses/:id
// @access  Private/Admin
router.put('/:id', [
  body('title').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Title must be less than 100 characters'),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 1000 }).withMessage('Description must be less than 1000 characters'),
  body('category').optional().custom(validateCategory).withMessage('Invalid category'),
  body('instructor').optional({ checkFalsy: true }).trim().isLength({ max: 100 }).withMessage('Instructor name must be less than 100 characters'),
  body('price').optional().isNumeric().isFloat({ min: 0 }).withMessage('Price must be a positive number')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const course = await Course.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    res.json({
      success: true,
      message: 'Course updated successfully',
      data: course
    });
  } catch (error) {
    console.error('Update course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating course'
    });
  }
});

// @desc    Delete course
// @route   DELETE /api/courses/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    await Course.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Course deleted successfully'
    });
  } catch (error) {
    console.error('Delete course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting course'
    });
  }
});

// @desc    Upload course thumbnail
// @route   POST /api/courses/:id/thumbnail
// @access  Private/Admin
router.post('/:id/thumbnail', (req, res, next) => {
  console.log('🖼️ Backend: Thumbnail upload request received');
  console.log('📋 Course ID:', req.params.id);
  console.log('📁 Request body keys:', Object.keys(req.body || {}));
  console.log('📄 Request files count:', req.files ? Object.keys(req.files).length : 0);
  console.log('🔐 Auth header present:', !!req.headers.authorization);
  console.log('👤 User authenticated:', !!req.user?.id);

  // Apply upload middleware
  upload.single('thumbnail')(req, res, (err) => {
    if (err) {
      console.error('❌ Multer error:', err);
      return handleMulterError(err, req, res, next);
    }
    next();
  });
}, async (req, res) => {
  try {
    console.log('📁 File received after multer:', !!req.file);
    console.log('📄 File details:', req.file ? {
      fieldname: req.file.fieldname,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    } : 'No file');

    if (!req.file) {
      console.log('❌ No file uploaded');
      return res.status(400).json({
        success: false,
        message: 'No thumbnail file uploaded'
      });
    }

    // Check if Cloudinary upload was successful, if not try manual upload
    let thumbnailUrl = req.file.secure_url || req.file.url || req.file.path;

    if (!thumbnailUrl && req.file.buffer) {
      console.log('🔄 CloudinaryStorage failed, trying manual upload...');
      try {
        // Manual upload to Cloudinary
        const uploadResult = await new Promise((resolve, reject) => {
          cloudinary.uploader.upload_stream(
            {
              folder: 'student-lms/thumbnails',
              transformation: [
                { width: 400, height: 300, crop: 'fill' },
                { quality: 'auto' }
              ],
              public_id: `course_${Date.now()}_${req.file.originalname.split('.')[0]}`
            },
            (error, result) => {
              if (error) reject(error);
              else resolve(result);
            }
          ).end(req.file.buffer);
        });

        thumbnailUrl = uploadResult.secure_url;
        console.log('✅ Manual Cloudinary upload successful:', thumbnailUrl);
      } catch (uploadError) {
        console.error('❌ Manual Cloudinary upload failed:', uploadError);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload to Cloudinary: ' + uploadError.message
        });
      }
    }

    if (!thumbnailUrl) {
      console.error('❌ No thumbnail URL available from any method');
      return res.status(500).json({
        success: false,
        message: 'Failed to get thumbnail URL'
      });
    }

    const course = await Course.findById(req.params.id);
    if (!course) {
      console.log('❌ Course not found:', req.params.id);
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    console.log('📚 Course found:', course.title);
    console.log('🔗 Thumbnail URL configured:', !!thumbnailUrl);

    course.thumbnail = thumbnailUrl;
    await course.save();

    console.log('✅ Course updated with thumbnail URL');

    res.json({
      success: true,
      message: 'Thumbnail uploaded successfully to Cloudinary',
      data: {
        thumbnailUrl,
        publicId: req.file.public_id,
        cloudinaryUrl: thumbnailUrl
      }
    });
  } catch (error) {
    console.error('❌ Upload thumbnail error:', error);
    res.status(500).json({
      success: false,
      message: 'Error uploading thumbnail: ' + error.message
    });
  }
});

// @desc    Add PDF to course (DEPRECATED - Use chapter-based uploads)
// @route   POST /api/courses/add-pdf
// @access  Private (Admin)
router.post('/add-pdf', protect, adminOnly, async (req, res) => {
  res.status(400).json({
    success: false,
    message: 'Course-level PDF uploads are no longer supported. Please use chapter-based PDF uploads instead. Navigate to Chapter Management and select a chapter to upload PDFs.'
  });
});

// @desc    Delete PDF from course
// @route   DELETE /api/courses/:courseId/pdfs/:pdfId
// @access  Private (Admin)
router.delete('/:courseId/pdfs/:pdfId', protect, adminOnly, async (req, res) => {
  try {
    const { courseId, pdfId } = req.params;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    // Find the PDF in the course
    const pdfIndex = course.pdfFiles.findIndex(pdf => pdf._id.toString() === pdfId);
    if (pdfIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'PDF not found in course'
      });
    }

    const pdf = course.pdfFiles[pdfIndex];

    // Delete from AWS S3
    try {
      const s3Client = new S3Client({
        region: process.env.AWS_REGION || 'eu-north-1',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
        }
      });

      const bucketName = process.env.AWS_S3_BUCKET_NAME || 'rahmafit-storage';
      const key = pdf.url.split('/').slice(-2).join('/'); // Extract key from URL

      const deleteCommand = new DeleteObjectCommand({
        Bucket: bucketName,
        Key: key
      });

      await s3Client.send(deleteCommand);
    } catch (s3Error) {
      console.error('Error deleting from S3:', s3Error);
      // Continue with database deletion even if S3 deletion fails
    }

    // Remove from course
    course.pdfFiles.splice(pdfIndex, 1);
    await course.save();

    res.json({
      success: true,
      message: 'PDF deleted successfully',
      data: {
        course: {
          id: course._id,
          title: course.title,
          totalPdfs: course.pdfFiles.length
        }
      }
    });

  } catch (error) {
    console.error('Delete PDF error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting PDF: ' + error.message
    });
  }
});

// @desc    Download PDF file
// @route   GET /api/courses/download-pdf
// @access  Private
router.get('/download-pdf', protect, async (req, res) => {
  try {
    const { url } = req.query;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: 'PDF URL is required'
      });
    }

    // For now, redirect to the S3 URL
    // In production, you might want to add additional security checks
    res.redirect(url);

  } catch (error) {
    console.error('Download PDF error:', error);
    res.status(500).json({
      success: false,
      message: 'Error downloading PDF: ' + error.message
    });
  }
});

export default router;
