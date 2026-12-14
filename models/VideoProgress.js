import mongoose from 'mongoose';

const videoProgressSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  video: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Video',
    required: true
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: true
  },
  part: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Part',
    required: true
  },
  topic: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Topic',
    required: true
  },
  chapter: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Chapter',
    required: true
  },
  currentTime: {
    type: Number, // in seconds
    default: 0
  },
  duration: {
    type: Number, // total video duration in seconds
    default: 0
  },
  watchedPercentage: {
    type: Number, // percentage watched (0-100)
    default: 0
  },
  isCompleted: {
    type: Boolean,
    default: false
  },
  completedAt: {
    type: Date,
    default: null
  },
  lastWatchedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Create compound index to ensure one progress record per student-video combination
videoProgressSchema.index({ student: 1, video: 1 }, { unique: true });
videoProgressSchema.index({ student: 1, course: 1 });
videoProgressSchema.index({ student: 1, chapter: 1 });

export default mongoose.model('VideoProgress', videoProgressSchema);

