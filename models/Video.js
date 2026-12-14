import mongoose from 'mongoose';

const videoSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Video title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    maxlength: [500, 'Description cannot be more than 500 characters'],
    default: ''
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: [true, 'Course reference is required']
  },
  part: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Part',
    required: [true, 'Part reference is required']
  },
  topic: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Topic',
    required: [true, 'Topic reference is required']
  },
  chapter: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Chapter',
    required: [true, 'Chapter reference is required']
  },
  cloudinaryPublicId: {
    type: String,
    required: false
  },
  cloudinaryUrl: {
    type: String,
    required: false
  },
  videoUrl: {
    type: String,
    required: false
  },
  duration: {
    type: Number, // in seconds
    default: 0
  },
  fileSize: {
    type: Number, // in bytes
    default: 0
  },
  format: {
    type: String,
    default: 'mp4'
  },
  quality: {
    type: String,
    enum: ['auto', 'low', 'medium', 'high', 'hd'],
    default: 'auto'
  },
  thumbnailUrl: {
    type: String,
    default: null
  },
  order: {
    type: Number,
    default: 0
  },
  isPublished: {
    type: Boolean,
    default: false
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  views: {
    type: Number,
    default: 0
  },
  metadata: {
    width: Number,
    height: Number,
    bitRate: Number,
    frameRate: Number
  }
}, {
  timestamps: true
});

// Index for efficient queries
videoSchema.index({ course: 1, part: 1, topic: 1, chapter: 1, order: 1 });
videoSchema.index({ cloudinaryPublicId: 1 }, { unique: true, sparse: true });

// Virtual for formatted duration
videoSchema.virtual('formattedDuration').get(function() {
  if (!this.duration) return '0:00';
  
  const minutes = Math.floor(this.duration / 60);
  const seconds = this.duration % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
});

// Virtual for formatted file size
videoSchema.virtual('formattedFileSize').get(function() {
  if (!this.fileSize) return '0 MB';
  
  const mb = this.fileSize / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
});

// Ensure virtuals are included in JSON
videoSchema.set('toJSON', { virtuals: true });
videoSchema.set('toObject', { virtuals: true });

export default mongoose.model('Video', videoSchema);
