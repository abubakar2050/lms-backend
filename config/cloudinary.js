import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import multer from 'multer';

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || "dy4ghtgca",
  api_key: process.env.CLOUDINARY_API_KEY || "633252666196879", 
  api_secret: process.env.CLOUDINARY_API_SECRET || "-Nysl561IYGLtc3KDkWu5xmWJ-w",
});

// Configure Cloudinary storage for multer with optimized settings
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async (req, file) => {
    console.log('🔧 Configuring Cloudinary storage for file:', file.originalname);
    const timestamp = Date.now();
    const originalName = file.originalname.split('.')[0].replace(/[^a-zA-Z0-9]/g, '_');
    const publicId = `video_${timestamp}_${originalName}`;
    
    console.log('📝 Generated public_id:', publicId);
    
    return {
      folder: 'student-lms/videos',
      resource_type: 'video',
      public_id: publicId,
      allowed_formats: ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv'],
      // Remove transformations during upload for speed - apply later when needed
      use_filename: false,
      unique_filename: true,
      // Optimize upload settings
      chunk_size: 6000000, // 6MB chunks for faster upload
      timeout: 120000, // 2 minutes timeout
      eager_async: true, // Process transformations asynchronously
      invalidate: false // Don't invalidate CDN cache during upload
    };
  }
});

// Configure multer with optimized settings for faster uploads
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit
    fieldSize: 100 * 1024 * 1024, // 100MB field size
  },
  fileFilter: (req, file, cb) => {
    console.log('🔍 File filter check:', {
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      fieldname: file.fieldname
    });
    
    // Check if this is a chunked upload
    const isChunkUpload = file.fieldname === 'chunk' && req.body.uploadId;
    
    // For chunked uploads, check the original filename from metadata
    if (isChunkUpload && req.body.fileName) {
      const originalFileName = req.body.fileName.toLowerCase();
      const allowedExtensions = ['.mp4', '.avi', '.mov', '.wmv', '.flv', '.webm', '.mkv'];
      const hasValidExtension = allowedExtensions.some(ext => originalFileName.endsWith(ext));
      
      if (hasValidExtension) {
        console.log('✅ Chunk accepted for file:', req.body.fileName);
        cb(null, true);
        return;
      } else {
        console.log('❌ Chunk rejected - invalid file extension:', req.body.fileName);
        cb(new Error('Only video files are allowed!'), false);
        return;
      }
    }
    
    // For regular uploads, check MIME type
    if (file.mimetype.startsWith('video/')) {
      console.log('✅ File accepted:', file.originalname);
      cb(null, true);
    } else {
      console.log('❌ File rejected:', file.originalname, 'mimetype:', file.mimetype);
      cb(new Error('Only video files are allowed!'), false);
    }
  },
});

// Helper function to delete video from Cloudinary
const deleteVideo = async (publicId) => {
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'video'
    });
    return result;
  } catch (error) {
    console.error('Error deleting video from Cloudinary:', error);
    throw error;
  }
};

// Helper function to get video details
const getVideoDetails = async (publicId) => {
  try {
    const result = await cloudinary.api.resource(publicId, {
      resource_type: 'video'
    });
    return result;
  } catch (error) {
    console.error('Error getting video details:', error);
    throw error;
  }
};

// Helper function to generate video URL with transformations
const generateVideoUrl = (publicId, options = {}) => {
  return cloudinary.url(publicId, {
    resource_type: 'video',
    secure: true,
    ...options
  });
};

export {
  cloudinary,
  upload,
  deleteVideo,
  getVideoDetails,
  generateVideoUrl
};
