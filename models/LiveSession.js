import mongoose from 'mongoose';

const liveSessionSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Live session title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    default: '',
    maxlength: [1000, 'Description cannot be more than 1000 characters']
  },
  instructor: {
    type: String,
    required: [true, 'Instructor name is required'],
    trim: true
  },
  price: {
    type: Number,
    required: [true, 'Price is required'],
    min: [0, 'Price cannot be negative']
  },
  thumbnail: {
    type: String,
    default: null
  },
  startDate: {
    type: Date,
    required: [true, 'Start date is required']
  },
  endDate: {
    type: Date,
    required: [true, 'End date is required']
  },
  duration: {
    type: Number, // in days
    required: [true, 'Duration is required'],
    min: [1, 'Duration must be at least 1 day']
  },
  schedule: {
    time: {
      type: String, // e.g., "10:00 AM"
      required: [true, 'Session time is required']
    },
    timezone: {
      type: String,
      default: 'UTC'
    },
    days: [{
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    }]
  },
  maxStudents: {
    type: Number,
    default: 50,
    min: [1, 'Maximum students must be at least 1']
  },
  status: {
    type: String,
    enum: ['Draft', 'Published', 'Ongoing', 'Completed', 'Cancelled'],
    default: 'Draft'
  },
  level: {
    type: String,
    enum: ['Beginner', 'Intermediate', 'Advanced'],
    default: 'Beginner'
  },
  category: {
    type: String,
    required: [true, 'Category is required']
  },
  enrolledStudents: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    enrolledAt: {
      type: Date,
      default: Date.now
    },
    enrollmentDate: {
      type: Date,
      required: true // The date when student enrolled (used for access control)
    }
  }],
  lectures: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LiveSessionLecture'
  }],
  requirements: [{
    type: String,
    trim: true
  }],
  whatYouWillLearn: [{
    type: String,
    trim: true
  }],
  tags: [{
    type: String,
    trim: true
  }]
}, {
  timestamps: true
});

// Virtual for total enrolled students
liveSessionSchema.virtual('totalEnrolledStudents').get(function() {
  return this.enrolledStudents ? this.enrolledStudents.length : 0;
});

// Virtual for total lectures
liveSessionSchema.virtual('totalLectures').get(function() {
  return this.lectures ? this.lectures.length : 0;
});

// Virtual for session status based on dates
liveSessionSchema.virtual('currentStatus').get(function() {
  const now = new Date();
  if (now < this.startDate) {
    return 'Upcoming';
  } else if (now >= this.startDate && now <= this.endDate) {
    return 'Ongoing';
  } else {
    return 'Completed';
  }
});

// Virtual for enrollment availability
liveSessionSchema.virtual('isEnrollmentOpen').get(function() {
  const now = new Date();
  // Allow enrollment anytime as long as session is published and not at max capacity
  // Students can enroll even after session starts, but will only access lectures from enrollment date
  return this.status === 'Published' && 
         (this.enrolledStudents?.length || 0) < this.maxStudents;
});

// Ensure virtuals are included in JSON
liveSessionSchema.set('toJSON', { virtuals: true });
liveSessionSchema.set('toObject', { virtuals: true });

export default mongoose.model('LiveSession', liveSessionSchema);
