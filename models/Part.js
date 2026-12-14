import mongoose from 'mongoose';

const partSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Part title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    default: '',
    maxlength: [1000, 'Description cannot be more than 1000 characters']
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: [true, 'Course reference is required']
  },
  order: {
    type: Number,
    required: [true, 'Part order is required'],
    min: [1, 'Order must be at least 1']
  },
  topics: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Topic'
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

// Ensure unique order per course
partSchema.index({ course: 1, order: 1 }, { unique: true });

// Virtual for total topics
partSchema.virtual('totalTopics').get(function() {
  return this.topics ? this.topics.length : 0;
});

// Virtual for total videos (calculated from topics)
partSchema.virtual('totalVideos').get(function() {
  // This will be populated when needed
  return 0;
});

export default mongoose.model('Part', partSchema);
