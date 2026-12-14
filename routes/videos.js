import express from 'express';
import { body, validationResult } from 'express-validator';
import Video from '../models/Video.js';
import Course from '../models/Course.js';
import Part from '../models/Part.js';
import Topic from '../models/Topic.js';
import Chapter from '../models/Chapter.js';
import { protect, adminOnly } from '../middleware/auth.js';
import { upload, deleteVideo, getVideoDetails, generateVideoUrl, cloudinary } from '../config/cloudinary.js';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import multer from 'multer';

const router = express.Router();

// S3 Configuration
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'eu-north-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

const bucketName = process.env.AWS_BUCKET || 'rahmafit-storage';

// Multer configuration for S3 proxy uploads
const s3Upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024 // 2GB limit
  },
  fileFilter: (req, file, cb) => {
    // Check if file is a video
    if (file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Only video files are allowed'), false);
    }
  }
});

// @desc    Get all videos with filters
// @route   GET /api/videos
// @access  Public
router.get('/', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      course, 
      chapter,
      published = true 
    } = req.query;

    // Build query
    const query = {};
    if (course) query.course = course;
    if (chapter) query.chapter = chapter;
    if (published === 'true') query.isPublished = true;

    const videos = await Video.find(query)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('uploadedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Video.countDocuments(query);

    res.json({
      success: true,
      data: {
        videos,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });
  } catch (error) {
    console.error('Get videos error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching videos'
    });
  }
});

// @desc    Get single video
// @route   GET /api/videos/:id
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const video = await Video.findById(req.params.id)
      .populate('course', 'title description')
      .populate('chapter', 'title description')
      .populate('uploadedBy', 'name email');

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found'
      });
    }

    // Increment view count
    video.views += 1;
    await video.save();

    res.json({
      success: true,
      data: video
    });
  } catch (error) {
    console.error('Get video error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching video'
    });
  }
});

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// In-memory storage for chunked uploads (in production, use Redis or database)
const chunkStorage = new Map();

// Cleanup function for expired uploads (run every 30 minutes)
setInterval(() => {
  const now = Date.now();
  const CLEANUP_TIMEOUT = 30 * 60 * 1000; // 30 minutes
  
  for (const [uploadId, uploadData] of chunkStorage.entries()) {
    if (uploadData.createdAt && (now - uploadData.createdAt) > CLEANUP_TIMEOUT) {
      console.log(`🧹 Cleaning up expired upload: ${uploadId}`);
      chunkStorage.delete(uploadId);
    }
  }
}, 30 * 60 * 1000); // Run every 30 minutes

// @desc    Test Cloudinary connection
// @route   GET /api/videos/test-cloudinary
// @access  Private/Admin
router.get('/test-cloudinary', async (req, res) => {
  try {
    console.log('🧪 Testing Cloudinary configuration...');
    console.log('Cloud Name configured:', !!process.env.CLOUDINARY_CLOUD_NAME);
    console.log('API Key configured:', !!process.env.CLOUDINARY_API_KEY);
    console.log('API Secret configured:', !!process.env.CLOUDINARY_API_SECRET);
    
    // Test API access
    const result = await cloudinary.api.resources({
      resource_type: 'video',
      max_results: 1
    });
    
    res.json({
      success: true,
      message: 'Cloudinary connection successful',
      data: {
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME || "dy4ghtgca",
        resources_found: result.resources.length
      }
    });
  } catch (error) {
    console.error('❌ Cloudinary test failed:', error);
    res.status(500).json({
      success: false,
      message: 'Cloudinary connection failed',
      error: error.message
    });
  }
});

// @desc    Upload video chunk
// @route   POST /api/videos/upload-chunk
// @access  Private/Admin
router.post('/upload-chunk', upload.single('chunk'), async (req, res) => {
  try {
    const { chunkIndex, totalChunks, uploadId, fileName, fileSize, title, courseId, partId, topicId, chapterId, description, originalMimeType } = req.body;
    
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No chunk uploaded'
      });
    }

    // Additional validation for chunked uploads
    if (originalMimeType && !originalMimeType.startsWith('video/')) {
      return res.status(400).json({
        success: false,
        message: 'Invalid file type. Only video files are allowed.'
      });
    }

    const chunkIdx = parseInt(chunkIndex);
    const totalChunksNum = parseInt(totalChunks);
    
    console.log(`📤 Received chunk ${chunkIdx + 1}/${totalChunksNum} for upload ${uploadId}`);

    // Initialize storage for this upload if not exists
    if (!chunkStorage.has(uploadId)) {
      chunkStorage.set(uploadId, {
        chunks: new Array(totalChunksNum).fill(null),
        metadata: { title, courseId, partId, topicId, chapterId, description, fileName, fileSize, originalMimeType },
        receivedChunks: 0,
        createdAt: Date.now()
      });
    }

    const uploadData = chunkStorage.get(uploadId);
    
    // Store the chunk data
    uploadData.chunks[chunkIdx] = req.file.buffer || req.file.path;
    uploadData.receivedChunks++;

    console.log(`📊 Progress: ${uploadData.receivedChunks}/${totalChunksNum} chunks received`);

    // If all chunks received, assemble and upload to Cloudinary
    if (uploadData.receivedChunks === totalChunksNum) {
      console.log('🔄 All chunks received, assembling file...');
      
      try {
        // Combine all chunks into a single buffer/stream
        let combinedBuffer;
        if (Buffer.isBuffer(uploadData.chunks[0])) {
          // If chunks are buffers, concatenate them
          combinedBuffer = Buffer.concat(uploadData.chunks);
        } else {
          // If chunks are file paths, read and combine them
          const fs = await import('fs');
          const buffers = [];
          for (const chunkPath of uploadData.chunks) {
            buffers.push(fs.readFileSync(chunkPath));
          }
          combinedBuffer = Buffer.concat(buffers);
          
          // Clean up temporary files
          for (const chunkPath of uploadData.chunks) {
            try {
              fs.unlinkSync(chunkPath);
            } catch (error) {
              console.error('Error cleaning up chunk file:', error);
            }
          }
        }

        console.log(`📁 Assembled file size: ${combinedBuffer.length} bytes`);

        // Upload assembled file to Cloudinary
        const timestamp = Date.now();
        const originalName = fileName.split('.')[0].replace(/[^a-zA-Z0-9]/g, '_');
        const publicId = `video_${timestamp}_${originalName}`;

        const uploadResult = await new Promise((resolve, reject) => {
          cloudinary.uploader.upload_stream(
            {
              resource_type: 'video',
              public_id: publicId,
              folder: 'student-lms/videos',
              chunk_size: 6000000,
              timeout: 120000,
              eager_async: true,
              invalidate: false
            },
            (error, result) => {
              if (error) {
                console.error('❌ Cloudinary upload error:', error);
                reject(error);
              } else {
                console.log('✅ Cloudinary upload successful:', result.public_id);
                resolve(result);
              }
            }
          ).end(combinedBuffer);
        });

        // Verify course and chapter exist
        const course = await Course.findById(courseId);
        if (!course) {
          return res.status(404).json({
            success: false,
            message: 'Course not found'
          });
        }

        const part = await Part.findById(partId);
        if (!part) {
          return res.status(404).json({
            success: false,
            message: 'Part not found'
          });
        }

        const topic = await Topic.findById(topicId);
        if (!topic) {
          return res.status(404).json({
            success: false,
            message: 'Topic not found'
          });
        }

        const chapter = await Chapter.findById(chapterId);
        if (!chapter) {
          return res.status(404).json({
            success: false,
            message: 'Chapter not found'
          });
        }

        // Get next order number for the chapter
        const lastVideo = await Video.findOne({ chapter: chapterId }).sort({ order: -1 });
        const order = lastVideo ? lastVideo.order + 1 : 1;

        // Create video record
        const video = await Video.create({
          title,
          description: description || '',
          course: courseId,
          part: partId,
          topic: topicId,
          chapter: chapterId,
          cloudinaryPublicId: uploadResult.public_id,
          cloudinaryUrl: uploadResult.secure_url,
          duration: 0, // Will be updated asynchronously
          fileSize: parseInt(fileSize),
          format: 'mp4',
          thumbnailUrl: generateVideoUrl(uploadResult.public_id, {
            resource_type: 'video',
            format: 'jpg',
            transformation: [
              { width: 300, height: 200, crop: 'fill' },
              { quality: 'auto' }
            ]
          }),
          order,
          uploadedBy: req.user.id,
          metadata: {
            width: null,
            height: null,
            bitRate: null,
            frameRate: null
          }
        });

        // Add video to chapter
        await Chapter.findByIdAndUpdate(chapterId, {
          $push: { videos: video._id }
        });

        // Populate the response
        await video.populate([
          { path: 'course', select: 'title' },
          { path: 'chapter', select: 'title' },
          { path: 'uploadedBy', select: 'name email' }
        ]);

        // Clean up chunk storage
        chunkStorage.delete(uploadId);

        // Asynchronously update video details
        setImmediate(async () => {
          try {
            console.log('🔄 Updating video details asynchronously for:', uploadResult.public_id);
            const detailedInfo = await getVideoDetails(uploadResult.public_id);
            await Video.findByIdAndUpdate(video._id, {
              duration: detailedInfo.duration || 0,
              fileSize: detailedInfo.bytes || parseInt(fileSize),
              metadata: {
                width: detailedInfo.width,
                height: detailedInfo.height,
                bitRate: detailedInfo.bit_rate,
                frameRate: detailedInfo.frame_rate
              }
            });
            console.log('✅ Video details updated successfully');
          } catch (error) {
            console.error('⚠️ Failed to update video details asynchronously:', error);
          }
        });

        res.status(201).json({
          success: true,
          message: 'Video uploaded successfully',
          data: video
        });

      } catch (error) {
        console.error('❌ Error assembling or uploading file:', error);
        chunkStorage.delete(uploadId);
        
        res.status(500).json({
          success: false,
          message: 'Failed to process uploaded chunks'
        });
      }
    } else {
      // Chunk received successfully, waiting for more
      res.json({
        success: true,
        message: `Chunk ${chunkIdx + 1}/${totalChunksNum} received`,
        chunksReceived: uploadData.receivedChunks,
        totalChunks: totalChunksNum
      });
    }

  } catch (error) {
    console.error('❌ Chunk upload error:', error);
    res.status(500).json({
      success: false,
      message: 'Error processing chunk'
    });
  }
});

// @desc    Upload video to Cloudinary (legacy single upload)
// @route   POST /api/videos/upload
// @access  Private/Admin
router.post('/upload', (req, res, next) => {
  console.log('🚀 Starting video upload process...');
  upload.single('video')(req, res, (err) => {
    if (err) {
      console.error('❌ Multer upload error:', err);
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload failed'
      });
    }
    console.log('✅ Multer upload completed successfully');
    next();
  });
}, [
  body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title is required and must be less than 100 characters'),
  body('courseId').isMongoId().withMessage('Valid course ID is required'),
  body('chapterId').isMongoId().withMessage('Valid chapter ID is required'),
  body('description').optional().isLength({ max: 500 }).withMessage('Description must be less than 500 characters')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    // Check if file was uploaded
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No video file uploaded'
      });
    }

    console.log('📁 Uploaded file details:', {
      filename: req.file.filename,
      path: req.file.path,
      public_id: req.file.public_id,
      secure_url: req.file.secure_url,
      size: req.file.size
    });

    // Extract Cloudinary data from different possible properties
    let cloudinaryPublicId = req.file.public_id;
    let cloudinarySecureUrl = req.file.secure_url || req.file.path;
    
    // If we don't have public_id, try to extract it from filename or path
    if (!cloudinaryPublicId) {
      // The filename from CloudinaryStorage should be the full public_id including folder
      if (req.file.filename) {
        cloudinaryPublicId = req.file.filename;
      } else if (req.file.path) {
        // Extract from URL: https://res.cloudinary.com/.../student-lms/videos/video_123.mp4
        const urlMatch = req.file.path.match(/\/student-lms\/videos\/([^\.]+)/);
        if (urlMatch) {
          cloudinaryPublicId = `student-lms/videos/${urlMatch[1]}`;
        }
      }
    }
    
    console.log('🔍 Extracted Cloudinary data:', {
      cloudinaryPublicId,
      cloudinarySecureUrl
    });

    // Validate that we have the required Cloudinary data
    if (!cloudinaryPublicId || !cloudinarySecureUrl) {
      return res.status(500).json({
        success: false,
        message: 'Video upload to Cloudinary failed - missing public_id or secure_url'
      });
    }

    const { title, description = '', courseId, chapterId, thumbnailUrl: providedThumbnail } = req.body;

    // Verify course and chapter exist
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Skip video details fetching during upload for speed - will be updated asynchronously
    console.log('⚡ Skipping video details fetch for faster upload');
    const videoDetails = {
      duration: 0,
      bytes: req.file.size || 0,
      format: 'mp4',
      width: null,
      height: null,
      bit_rate: null,
      frame_rate: null
    };

    // Get next order number for the chapter
    const lastVideo = await Video.findOne({ chapter: chapterId })
      .sort({ order: -1 });
    const order = lastVideo ? lastVideo.order + 1 : 1;

    // Create video record
    const video = await Video.create({
      title,
      description,
      course: courseId,
      chapter: chapterId,
      cloudinaryPublicId: cloudinaryPublicId,
      cloudinaryUrl: cloudinarySecureUrl,
      duration: videoDetails.duration || 0,
      fileSize: videoDetails.bytes || 0,
      format: videoDetails.format || 'mp4',
      thumbnailUrl: providedThumbnail || generateVideoUrl(cloudinaryPublicId, {
        resource_type: 'video',
        format: 'jpg',
        transformation: [
          { width: 300, height: 200, crop: 'fill' },
          { quality: 'auto' }
        ]
      }),
      order,
      uploadedBy: req.user.id,
      metadata: {
        width: videoDetails.width,
        height: videoDetails.height,
        bitRate: videoDetails.bit_rate,
        frameRate: videoDetails.frame_rate
      }
    });

    // Add video to chapter
    await Chapter.findByIdAndUpdate(chapterId, {
      $push: { videos: video._id }
    });

    // Populate the response
    await video.populate([
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' },
      { path: 'uploadedBy', select: 'name email' }
    ]);

    // Asynchronously update video details after response is sent
    setImmediate(async () => {
      try {
        console.log('🔄 Updating video details asynchronously for:', cloudinaryPublicId);
        const detailedInfo = await getVideoDetails(cloudinaryPublicId);
        await Video.findByIdAndUpdate(video._id, {
          duration: detailedInfo.duration || 0,
          fileSize: detailedInfo.bytes || videoDetails.bytes,
          metadata: {
            width: detailedInfo.width,
            height: detailedInfo.height,
            bitRate: detailedInfo.bit_rate,
            frameRate: detailedInfo.frame_rate
          }
        });
        console.log('✅ Video details updated successfully');
      } catch (error) {
        console.error('⚠️ Failed to update video details asynchronously:', error);
      }
    });

    res.status(201).json({
      success: true,
      message: 'Video uploaded successfully',
      data: video
    });
  } catch (error) {
    console.error('Video upload error:', error);
    
    // If there was an error, try to delete the uploaded file from Cloudinary
    if (req.file && cloudinaryPublicId) {
      try {
        await deleteVideo(cloudinaryPublicId);
      } catch (deleteError) {
        console.error('Error deleting video from Cloudinary:', deleteError);
      }
    }

    res.status(500).json({
      success: false,
      message: 'Error uploading video'
    });
  }
});

// @desc    Update video
// @route   PUT /api/videos/:id
// @access  Private/Admin
router.put('/:id', [
  body('title').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Title must be between 1 and 100 characters'),
  body('description').optional().isLength({ max: 500 }).withMessage('Description must be less than 500 characters'),
  body('isPublished').optional().isBoolean().withMessage('isPublished must be a boolean'),
  body('order').optional().isInt({ min: 1 }).withMessage('Order must be a positive integer')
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

    const video = await Video.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    ).populate([
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' },
      { path: 'uploadedBy', select: 'name email' }
    ]);

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found'
      });
    }

    res.json({
      success: true,
      message: 'Video updated successfully',
      data: video
    });
  } catch (error) {
    console.error('Update video error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating video'
    });
  }
});

// @desc    Delete video
// @route   DELETE /api/videos/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);

    if (!video) {
      return res.status(404).json({
        success: false,
        message: 'Video not found'
      });
    }

    // Delete video from Cloudinary
    await deleteVideo(video.cloudinaryPublicId);

    // Remove video from chapter
    await Chapter.findByIdAndUpdate(video.chapter, {
      $pull: { videos: video._id }
    });

    // Delete video record
    await Video.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Video deleted successfully'
    });
  } catch (error) {
    console.error('Delete video error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting video'
    });
  }
});

// @desc    Create video from URL
// @route   POST /api/videos/create-from-url
// @access  Private/Admin
router.post('/create-from-url', [
  body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title is required and must be less than 100 characters'),
  body('courseId').isMongoId().withMessage('Valid course ID is required'),
  body('chapterId').isMongoId().withMessage('Valid chapter ID is required'),
  body('videoUrl').isURL().withMessage('Valid video URL is required'),
  body('description').optional().isLength({ max: 500 }).withMessage('Description must be less than 500 characters')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { title, description = '', courseId, chapterId, videoUrl } = req.body;

    // Verify course and chapter exist
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Get next order number for the chapter
    const lastVideo = await Video.findOne({ chapter: chapterId })
      .sort({ order: -1 });
    const order = lastVideo ? lastVideo.order + 1 : 1;

    // Generate thumbnail URL for YouTube/Vimeo videos
    let thumbnailUrl = null;
    if (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be')) {
      const videoId = videoUrl.includes('youtu.be') 
        ? videoUrl.split('youtu.be/')[1]?.split('?')[0]
        : videoUrl.split('v=')[1]?.split('&')[0];
      if (videoId) {
        thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
      }
    } else if (videoUrl.includes('vimeo.com')) {
      // For Vimeo, we'd need to use their API to get thumbnail
      // For now, we'll leave it null
      thumbnailUrl = null;
    }

    // Generate a unique identifier for URL-based videos
    const urlVideoId = `url_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Create video record
    const videoData = {
      title,
      description,
      course: courseId,
      chapter: chapterId,
      videoUrl,
      cloudinaryPublicId: urlVideoId, // Use unique identifier for URL-based videos
      cloudinaryUrl: videoUrl, // Use the video URL as the cloudinary URL for consistency
      duration: 0, // Will be updated if we can determine it
      fileSize: 0, // Unknown for URL-based videos
      format: 'url',
      thumbnailUrl,
      order,
      uploadedBy: req.user.id,
      metadata: {
        width: null,
        height: null,
        bitRate: null,
        frameRate: null
      }
    };

    const video = await Video.create(videoData);

    // Add video to chapter
    await Chapter.findByIdAndUpdate(chapterId, {
      $push: { videos: video._id }
    });

    // Populate the response
    await video.populate([
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' },
      { path: 'uploadedBy', select: 'name email' }
    ]);

    res.status(201).json({
      success: true,
      message: 'Video created successfully',
      data: video
    });
  } catch (error) {
    console.error('Create video from URL error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating video from URL'
    });
  }
});

// @desc    Get videos for a specific chapter
// @route   GET /api/videos/chapter/:chapterId
// @access  Private/Admin
router.get('/chapter/:chapterId', async (req, res) => {
  try {
    const videos = await Video.find({ chapter: req.params.chapterId })
      .populate('uploadedBy', 'name email')
      .sort({ order: 1 });

    res.json({
      success: true,
      data: videos
    });
  } catch (error) {
    console.error('Get chapter videos error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapter videos'
    });
  }
});

// @desc    Create video from AWS upload
// @route   POST /api/videos/create-from-aws
// @access  Private (Admin)
router.post('/create-from-aws', [
  protect,
  adminOnly,
  body('title')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Title is required and must be less than 100 characters'),
  body('courseId')
    .isMongoId()
    .withMessage('Valid course ID is required'),
  body('chapterId')
    .isMongoId()
    .withMessage('Valid chapter ID is required'),
  body('partId')
    .isMongoId()
    .withMessage('Valid part ID is required'),
  body('topicId')
    .isMongoId()
    .withMessage('Valid topic ID is required'),
  body('videoUrl')
    .isURL()
    .withMessage('Valid video URL is required'),
  body('description')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Description must be less than 500 characters')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.error('Validation errors for AWS video creation:', errors.array());
      console.error('Request body:', req.body);
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { 
      title, 
      description = '', 
      courseId, 
      chapterId, 
      partId,
      topicId,
      videoUrl,
      cloudinaryUrl,
      cloudinaryPublicId,
      duration = 0,
      fileSize = 0,
      format = 'mp4',
      thumbnailUrl = null,
      metadata = {}
    } = req.body;

    // Verify course and chapter exist
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Verify chapter belongs to course
    if (chapter.course.toString() !== courseId) {
      return res.status(400).json({
        success: false,
        message: 'Chapter does not belong to the selected course'
      });
    }

    // Verify part/topic match chapter
    if (chapter.part.toString() !== partId) {
      return res.status(400).json({
        success: false,
        message: 'Chapter does not belong to the selected part'
      });
    }
    if (chapter.topic.toString() !== topicId) {
      return res.status(400).json({
        success: false,
        message: 'Chapter does not belong to the selected topic'
      });
    }

    // Get the next order number for this chapter
    const lastVideo = await Video.findOne({ chapter: chapterId })
      .sort({ order: -1 });
    const order = lastVideo ? lastVideo.order + 1 : 1;

    // Create video record
    const videoData = {
      title,
      description,
      course: courseId,
      part: partId,
      topic: topicId,
      chapter: chapterId,
      videoUrl,
      cloudinaryUrl: cloudinaryUrl || videoUrl,
      cloudinaryPublicId: cloudinaryPublicId || `aws_${Date.now()}`,
      duration,
      fileSize,
      format,
      thumbnailUrl,
      order,
      uploadedBy: req.user.id,
      metadata: {
        width: metadata.width || null,
        height: metadata.height || null,
        bitRate: metadata.bitRate || null,
        frameRate: metadata.frameRate || null
      }
    };

    const video = await Video.create(videoData);

    // Add video to chapter
    await Chapter.findByIdAndUpdate(chapterId, {
      $push: { videos: video._id }
    });

    // Populate the response
    await video.populate([
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' },
      { path: 'uploadedBy', select: 'name email' }
    ]);

    res.status(201).json({
      success: true,
      message: 'Video created successfully from AWS upload',
      data: video
    });
  } catch (error) {
    console.error('Create video from AWS error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating video from AWS upload'
    });
  }
});

// @desc    Upload video to S3 via backend proxy (CORS-free)
// @route   POST /api/videos/upload-to-s3
// @access  Private/Admin
router.post('/upload-to-s3', protect, adminOnly, s3Upload.single('video'), [
  body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title is required and must be less than 100 characters'),
  body('courseId').isMongoId().withMessage('Valid course ID is required'),
  body('chapterId').isMongoId().withMessage('Valid chapter ID is required'),
  body('description').optional().isLength({ max: 500 }).withMessage('Description must be less than 500 characters')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    // Check if file was uploaded
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No video file uploaded'
      });
    }

    const { title, description = '', courseId, chapterId, thumbnailUrl: providedThumb } = req.body;

    // Verify course and chapter exist
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: 'Course not found'
      });
    }

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Generate unique file key for S3
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const randomId = Math.random().toString(36).substr(2, 9);
    const fileExtension = req.file.originalname.split('.').pop();
    const fileKey = `videos/${timestamp}-${randomId}-${req.file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_')}`;

    console.log('🚀 Uploading to S3:', {
      bucket: bucketName,
      key: fileKey,
      size: req.file.size,
      type: req.file.mimetype
    });

    // Upload to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: bucketName,
      Key: fileKey,
      Body: req.file.buffer,
      ContentType: req.file.mimetype,
      ContentLength: req.file.size,
      Metadata: {
        originalName: req.file.originalname,
        uploadDate: new Date().toISOString(),
        fileSize: req.file.size.toString()
      }
    });

    const s3Result = await s3Client.send(uploadCommand);
    console.log('✅ S3 upload successful:', s3Result);

    // Generate the public URL
    const videoUrl = `https://${bucketName}.s3.${process.env.AWS_REGION || 'eu-north-1'}.amazonaws.com/${fileKey}`;

    // Get next order number for the chapter
    const lastVideo = await Video.findOne({ chapter: chapterId })
      .sort({ order: -1 });
    const order = lastVideo ? lastVideo.order + 1 : 1;

    // Create video record
    const video = await Video.create({
      title,
      description,
      course: courseId,
      chapter: chapterId,
      videoUrl,
      cloudinaryUrl: videoUrl, // Use S3 URL as cloudinary URL for consistency
      cloudinaryPublicId: `s3_${Date.now()}`, // Use S3 identifier
      duration: 0, // Will be updated if we can determine it
      fileSize: req.file.size,
      format: fileExtension,
      thumbnailUrl: providedThumb || null,
      order,
      uploadedBy: req.user.id,
      metadata: {
        width: null,
        height: null,
        bitRate: null,
        frameRate: null
      }
    });

    // Add video to chapter
    await Chapter.findByIdAndUpdate(chapterId, {
      $push: { videos: video._id }
    });

    // Populate the response
    await video.populate([
      { path: 'course', select: 'title' },
      { path: 'chapter', select: 'title' },
      { path: 'uploadedBy', select: 'name email' }
    ]);

    res.status(201).json({
      success: true,
      message: 'Video uploaded to S3 successfully',
      data: video
    });

  } catch (error) {
    console.error('S3 proxy upload error:', error);
    res.status(500).json({
      success: false,
      message: 'Error uploading video to S3'
    });
  }
});

export default router;
