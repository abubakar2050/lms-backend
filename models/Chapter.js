import mongoose from 'mongoose';

const chapterSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Chapter title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    default: '',
    maxlength: [500, 'Description cannot be more than 500 characters']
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
  order: {
    type: Number,
    required: [true, 'Chapter order is required'],
    min: [1, 'Order must be at least 1']
  },
  videos: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Video'
  }],
  quizzes: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Quiz'
  }],
  pdfFiles: [{
    title: {
      type: String,
      required: true
    },
    url: {
      type: String,
      required: true
    },
    fileName: {
      type: String,
      required: true
    },
    fileSize: {
      type: Number,
      required: true
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    }
  }],
  isPublished: {
    type: Boolean,
    default: false
  },
  duration: {
    type: Number, // in minutes
    default: 0
  }
}, {
  timestamps: true
});

// Ensure unique order per topic
chapterSchema.index({ topic: 1, order: 1 }, { unique: true });

// Virtual for total videos
chapterSchema.virtual('totalVideos').get(function() {
  return this.videos ? this.videos.length : 0;
});

// Virtual for total quizzes
chapterSchema.virtual('totalQuizzes').get(function() {
  return this.quizzes ? this.quizzes.length : 0;
});

// Virtual for total PDF files
chapterSchema.virtual('totalPdfs').get(function() {
  return this.pdfFiles ? this.pdfFiles.length : 0;
});

// Ensure virtuals are included in JSON
chapterSchema.set('toJSON', { virtuals: true });
chapterSchema.set('toObject', { virtuals: true });

export default mongoose.model('Chapter', chapterSchema);
