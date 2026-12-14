import express from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import LiveSession from '../models/LiveSession.js';
import LiveSessionLecture from '../models/LiveSessionLecture.js';
import LiveSessionEnrollment from '../models/LiveSessionEnrollment.js';
import User from '../models/User.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = express.Router();

// S3 Configuration (matching videos.js exactly)
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'eu-north-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

// Use same bucket name env var as videos.js
const bucketName = process.env.AWS_BUCKET || process.env.S3_BUCKET_NAME || 'rahmafit-storage';

// Multer configuration for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2GB limit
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

// Apply admin protection to all routes
// router.use(protect);
// router.use(adminOnly);


// @desc    Create new live session
// @route   POST /api/admin/live-sessions
// @access  Admin
router.post('/', async (req, res) => {
  try {
    
    const {
      title,
      description,
      instructor,
      price,
      thumbnail,
      startDate,
      endDate,
      duration,
      schedule,
      maxStudents,
      level,
      category,
      requirements,
      whatYouWillLearn,
      tags
    } = req.body;
    
    // Validate required fields
    if (!title || !description || !instructor || !price || !startDate || !endDate || !duration) {
      return res.status(400).json({
        success: false,
        message: 'Required fields are missing'
      });
    }
    
    // Validate dates
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    if (start >= end) {
      return res.status(400).json({
        success: false,
        message: 'End date must be after start date'
      });
    }
    
    if (start < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'Start date cannot be in the past'
      });
    }
    

    const liveSession = await LiveSession.create({
      title,
      description,
      instructor,
      price,
      thumbnail,
      startDate: start,
      endDate: end,
      duration,
      schedule,
      maxStudents: maxStudents || 50,
      level: level || 'Beginner',
      category,
      requirements: requirements || [],
      whatYouWillLearn: whatYouWillLearn || [],
      tags: tags || []
    });

    
    res.status(201).json({
      success: true,
      message: 'Live session created successfully',
      data: liveSession
    });
  } catch (error) {
    console.error('Error creating live session:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error creating live session'
    });
  }
});

// @desc    Get all live sessions for admin
// @route   GET /api/admin/live-sessions
// @access  Admin
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    
    const query = {};
    if (status) query.status = status;
    
    const liveSessions = await LiveSession.find(query)
      .populate('instructor', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
    
    const total = await LiveSession.countDocuments(query);
    
    res.json({
      success: true,
      data: {
        liveSessions,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
        total
      }
    });
  } catch (error) {
    console.error('Error fetching live sessions:', error);
    res.status(500).json({ success: false, message: 'Error fetching live sessions' });
  }
});

// @desc    Get single live session for admin
// @route   GET /api/admin/live-sessions/:id
// @access  Admin
router.get('/:id', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id)
      .populate('instructor', 'name email')
      .populate('enrolledStudents.student', 'name email')
      .populate({
        path: 'lectures',
        options: { sort: { dayNumber: 1 } }
      });
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    res.json({
      success: true,
      data: liveSession
    });
  } catch (error) {
    console.error('Error fetching live session:', error);
    res.status(500).json({ success: false, message: 'Error fetching live session' });
  }
});

// @desc    Update live session
// @route   PUT /api/admin/live-sessions/:id
// @access  Admin
router.put('/:id', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id);
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    // Don't allow updating if session has started and has enrollments
    if (liveSession.status === 'Ongoing' && liveSession.enrolledStudents.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot update live session that has started with enrollments'
      });
    }
    
    const updatedLiveSession = await LiveSession.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );
    
    res.json({
      success: true,
      message: 'Live session updated successfully',
      data: updatedLiveSession
    });
  } catch (error) {
    console.error('Error updating live session:', error);
    res.status(500).json({ success: false, message: 'Error updating live session' });
  }
});

// @desc    Delete live session
// @route   DELETE /api/admin/live-sessions/:id
// @access  Admin
router.delete('/:id', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id);
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    // Don't allow deleting if session has enrollments
    if (liveSession.enrolledStudents.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete live session with enrollments'
      });
    }
    
    // Delete associated lectures
    await LiveSessionLecture.deleteMany({ liveSession: req.params.id });
    
    // Delete the live session
    await LiveSession.findByIdAndDelete(req.params.id);
    
    res.json({
      success: true,
      message: 'Live session deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting live session:', error);
    res.status(500).json({ success: false, message: 'Error deleting live session' });
  }
});

// @desc    Update live session status
// @route   PUT /api/admin/live-sessions/:id/status
// @access  Admin
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    
    if (!status) {
      return res.status(400).json({
        success: false,
        message: 'Status is required'
      });
    }
    
    const validStatuses = ['Draft', 'Published', 'Ongoing', 'Completed', 'Cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status. Must be one of: ' + validStatuses.join(', ')
      });
    }
    
    const liveSession = await LiveSession.findById(req.params.id);
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    // Update the status
    liveSession.status = status;
    await liveSession.save();
    
    res.json({
      success: true,
      message: 'Live session status updated successfully',
      data: liveSession
    });
  } catch (error) {
    console.error('Error updating live session status:', error);
    res.status(500).json({ success: false, message: 'Error updating live session status' });
  }
});

// @desc    Create lecture for live session
// @route   POST /api/admin/live-sessions/:id/lectures
// @access  Admin
router.post('/:id/lectures', async (req, res) => {
  try {
    const {
      title,
      description,
      dayNumber,
      scheduledDate,
      duration,
      materials
    } = req.body;
    
    // Validate required fields
    if (!title || !dayNumber || !scheduledDate || !duration) {
      return res.status(400).json({
        success: false,
        message: 'Required fields are missing'
      });
    }
    
    // Check if live session exists
    const liveSession = await LiveSession.findById(req.params.id);
    if (!liveSession) {
      return res.status(404).json({
        success: false,
        message: 'Live session not found'
      });
    }
    
    // Check if day number already exists
    const existingLecture = await LiveSessionLecture.findOne({
      liveSession: req.params.id,
      dayNumber
    });
    
    if (existingLecture) {
      return res.status(400).json({
        success: false,
        message: 'Lecture for this day already exists'
      });
    }
    
    const lecture = await LiveSessionLecture.create({
      liveSession: req.params.id,
      title,
      description: description || '',
      dayNumber,
      scheduledDate: new Date(scheduledDate),
      duration,
      materials: materials || []
    });
    
    // Add lecture to live session
    await LiveSession.findByIdAndUpdate(req.params.id, {
      $push: { lectures: lecture._id }
    });
    
    res.status(201).json({
      success: true,
      message: 'Lecture created successfully',
      data: lecture
    });
  } catch (error) {
    console.error('Error creating lecture:', error);
    res.status(500).json({ success: false, message: 'Error creating lecture' });
  }
});

// @desc    Update lecture
// @route   PUT /api/admin/live-sessions/:id/lectures/:lectureId
// @access  Admin
router.put('/:id/lectures/:lectureId', async (req, res) => {
  try {
    const lecture = await LiveSessionLecture.findById(req.params.lectureId);
    
    if (!lecture) {
      return res.status(404).json({ success: false, message: 'Lecture not found' });
    }
    
    const updatedLecture = await LiveSessionLecture.findByIdAndUpdate(
      req.params.lectureId,
      req.body,
      { new: true, runValidators: true }
    );
    
    res.json({
      success: true,
      message: 'Lecture updated successfully',
      data: updatedLecture
    });
  } catch (error) {
    console.error('Error updating lecture:', error);
    res.status(500).json({ success: false, message: 'Error updating lecture' });
  }
});

// @desc    Upload recorded lecture video (URL method)
// @route   POST /api/admin/live-sessions/:id/lectures/:lectureId/upload-recording
// @access  Admin
router.post('/:id/lectures/:lectureId/upload-recording', async (req, res) => {
  try {
    const { recordedVideoUrl, recordedVideoKey, recordingDuration } = req.body;
    
    if (!recordedVideoUrl) {
      return res.status(400).json({
        success: false,
        message: 'Recorded video URL is required'
      });
    }
    
    const lecture = await LiveSessionLecture.findById(req.params.lectureId);
    
    if (!lecture) {
      return res.status(404).json({ success: false, message: 'Lecture not found' });
    }
    
    // Update lecture with recording details
    lecture.recordedVideoUrl = recordedVideoUrl;
    lecture.recordedVideoKey = recordedVideoKey || null;
    lecture.recordingDuration = recordingDuration || 0;
    lecture.status = 'Completed';
    
    await lecture.save();
    
    res.json({
      success: true,
      message: 'Recording uploaded successfully',
      data: lecture
    });
  } catch (error) {
    console.error('Error uploading recording:', error);
    res.status(500).json({ success: false, message: 'Error uploading recording' });
  }
});

// @desc    Upload recorded lecture video file
// @route   POST /api/admin/live-sessions/:id/lectures/:lectureId/upload-video
// @access  Admin
router.post('/:id/lectures/:lectureId/upload-video', (req, res, next) => {
  console.log('🚀 Starting live session video upload process...');
  upload.single('video')(req, res, (err) => {
    if (err) {
      console.error('❌ Multer upload error:', err);
      
      // Handle multer-specific errors
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'File too large. Maximum size is 2GB.'
          });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({
            success: false,
            message: 'Unexpected field name. Use "video" as field name.'
          });
        }
        return res.status(400).json({
          success: false,
          message: `File upload error: ${err.message}`
        });
      }
      
      // Handle other upload errors (like file filter errors)
      if (err.message === 'Only video files are allowed') {
        return res.status(400).json({
          success: false,
          message: 'Only video files are allowed'
        });
      }
      
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload failed'
      });
    }
    console.log('✅ Multer upload completed successfully');
    next();
  });
}, async (req, res) => {
  try {
    console.log('📥 Request received:', {
      liveSessionId: req.params.id,
      lectureId: req.params.lectureId,
      hasFile: !!req.file,
      fileInfo: req.file ? {
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size
      } : null
    });

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No video file uploaded'
      });
    }

    const lecture = await LiveSessionLecture.findById(req.params.lectureId);
    
    if (!lecture) {
      return res.status(404).json({ 
        success: false, 
        message: 'Lecture not found' 
      });
    }

    // Generate unique file key for S3
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const randomId = Math.random().toString(36).substr(2, 9);
    const fileKey = `live-sessions/${lecture.liveSession}/${lecture._id}/${timestamp}-${randomId}-${req.file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_')}`;

    console.log('🚀 Uploading live session video to S3:', {
      bucket: bucketName,
      key: fileKey,
      size: req.file.size,
      type: req.file.mimetype,
      region: process.env.AWS_REGION || 'eu-north-1'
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
        fileSize: req.file.size.toString(),
        lectureId: lecture._id.toString(),
        liveSessionId: lecture.liveSession.toString()
      }
    });

    try {
      const s3Result = await s3Client.send(uploadCommand);
      console.log('✅ S3 upload successful:', s3Result);
    } catch (s3Error) {
      console.error('❌ S3 upload failed:', s3Error);
      console.error('❌ S3 Error details:', {
        name: s3Error.name,
        message: s3Error.message,
        code: s3Error.code,
        $metadata: s3Error.$metadata,
        requestId: s3Error.$metadata?.requestId,
        httpStatusCode: s3Error.$metadata?.httpStatusCode,
        region: process.env.AWS_REGION || 'eu-north-1',
        bucketName: bucketName
      });
      
      // Extract more details from error if available
      let errorMessage = s3Error.message || 'Unable to upload to S3. Please check S3 credentials and configuration.';
      
      // Check if it's an endpoint/region error
      if (s3Error.code === 'PermanentRedirect' || s3Error.message?.includes('endpoint')) {
        errorMessage = `S3 region/endpoint error: ${s3Error.message}. Please check AWS_REGION environment variable. Current region: ${process.env.AWS_REGION || 'eu-north-1'}`;
      }
      
      return res.status(500).json({
        success: false,
        message: `S3 upload failed: ${errorMessage}`
      });
    }

    // Generate the public URL
    const videoUrl = `https://${bucketName}.s3.${process.env.AWS_REGION || 'eu-north-1'}.amazonaws.com/${fileKey}`;

    // Update lecture with video details
    try {
      lecture.recordedVideoUrl = videoUrl;
      lecture.recordedVideoKey = fileKey;
      lecture.recordingDuration = 0; // Will be updated if we can determine it
      lecture.status = 'Completed';
      
      await lecture.save();
      console.log('✅ Lecture updated successfully');
    } catch (dbError) {
      console.error('❌ Database save failed:', dbError);
      return res.status(500).json({
        success: false,
        message: `Failed to save lecture: ${dbError.message || 'Database error'}`
      });
    }

    res.json({
      success: true,
      message: 'Video uploaded successfully',
      data: {
        lecture,
        videoUrl,
        fileKey
      }
    });
  } catch (error) {
    console.error('❌ Error uploading video:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false, 
      message: `Error uploading video: ${error.message || 'Unknown error occurred. Please check server logs.'}`
    });
  }
});

// @desc    Get live session enrollments
// @route   GET /api/admin/live-sessions/:id/enrollments
// @access  Admin
router.get('/:id/enrollments', async (req, res) => {
  try {
    const enrollments = await LiveSessionEnrollment.find({ liveSession: req.params.id })
      .populate('student', 'name email')
      .populate('paymentId', 'status paidAt')
      .sort({ enrollmentDate: -1 });
    
    res.json({
      success: true,
      data: enrollments
    });
  } catch (error) {
    console.error('Error fetching enrollments:', error);
    res.status(500).json({ success: false, message: 'Error fetching enrollments' });
  }
});

// @desc    Get lecture attendance
// @route   GET /api/admin/live-sessions/:id/lectures/:lectureId/attendance
// @access  Admin
router.get('/:id/lectures/:lectureId/attendance', async (req, res) => {
  try {
    const lecture = await LiveSessionLecture.findById(req.params.lectureId)
      .populate('attendance.student', 'name email');
    
    if (!lecture) {
      return res.status(404).json({ success: false, message: 'Lecture not found' });
    }
    
    res.json({
      success: true,
      data: {
        lecture: lecture,
        attendance: lecture.attendance,
        attendanceCount: lecture.attendanceCount
      }
    });
  } catch (error) {
    console.error('Error fetching attendance:', error);
    res.status(500).json({ success: false, message: 'Error fetching attendance' });
  }
});

// @desc    Get single lecture
// @route   GET /api/admin/live-sessions/:id/lectures/:lectureId
// @access  Admin
router.get('/:id/lectures/:lectureId', async (req, res) => {
  try {
    const lecture = await LiveSessionLecture.findOne({ 
      _id: req.params.lectureId,
      liveSession: req.params.id 
    });

    if (!lecture) {
      return res.status(404).json({ 
        success: false, 
        message: 'Lecture not found' 
      });
    }

    res.json({
      success: true,
      data: lecture
    });
  } catch (error) {
    console.error('Error fetching lecture:', error);
    res.status(500).json({ success: false, message: 'Error fetching lecture' });
  }
});

// @desc    Get live session analytics
// @route   GET /api/admin/live-sessions/:id/analytics
// @access  Admin
router.get('/:id/analytics', async (req, res) => {
  try {
    const liveSession = await LiveSession.findById(req.params.id)
      .populate('enrolledStudents.student', 'name email')
      .populate('lectures');
    
    if (!liveSession) {
      return res.status(404).json({ success: false, message: 'Live session not found' });
    }
    
    // Get enrollment analytics
    const enrollments = await LiveSessionEnrollment.find({ liveSession: req.params.id });
    
    const analytics = {
      totalEnrolled: liveSession.enrolledStudents.length,
      totalLectures: liveSession.lectures.length,
      completedLectures: liveSession.lectures.filter(l => l.status === 'Completed').length,
      averageAttendance: 0,
      totalRevenue: enrollments.reduce((sum, enrollment) => sum + enrollment.amount, 0),
      enrollmentTrend: [],
      attendanceByLecture: []
    };
    
    // Calculate average attendance
    if (liveSession.lectures.length > 0) {
      const totalAttendance = liveSession.lectures.reduce((sum, lecture) => 
        sum + lecture.attendanceCount, 0);
      analytics.averageAttendance = Math.round(totalAttendance / liveSession.lectures.length);
    }
    
    // Get attendance by lecture
    analytics.attendanceByLecture = liveSession.lectures.map(lecture => ({
      dayNumber: lecture.dayNumber,
      title: lecture.title,
      attendanceCount: lecture.attendanceCount,
      scheduledDate: lecture.scheduledDate
    }));
    
    res.json({
      success: true,
      data: analytics
    });
  } catch (error) {
    console.error('Error fetching analytics:', error);
    res.status(500).json({ success: false, message: 'Error fetching analytics' });
  }
});

export default router;
