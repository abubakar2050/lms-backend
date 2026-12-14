import mongoose from 'mongoose';

const topicSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Topic title is required'],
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
  order: {
    type: Number,
    required: [true, 'Topic order is required'],
    min: [1, 'Order must be at least 1']
  },
  chapters: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Chapter'
  }],
  isPublished: {
    type: Boolean,
    default: false
  },
  duration: {
    type: Number, // in minutes
    default: 0
  },
  thumbnail: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Ensure unique order per part
topicSchema.index({ part: 1, order: 1 }, { unique: true });

// Virtual for total chapters
topicSchema.virtual('totalChapters').get(function() {
  return this.chapters ? this.chapters.length : 0;
});

// Virtual for total videos (calculated from chapters)
topicSchema.virtual('totalVideos').get(function() {
  // This will be populated when needed
  return 0;
});

export default mongoose.model('Topic', topicSchema);
