import mongoose from 'mongoose';

const liveSessionLectureSchema = new mongoose.Schema({
  liveSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LiveSession',
    required: [true, 'Live session reference is required']
  },
  title: {
    type: String,
    required: [true, 'Lecture title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    maxlength: [500, 'Description cannot be more than 500 characters'],
    default: ''
  },
  dayNumber: {
    type: Number,
    required: [true, 'Day number is required'],
    min: [1, 'Day number must be at least 1']
  },
  scheduledDate: {
    type: Date,
    required: [true, 'Scheduled date is required']
  },
  duration: {
    type: Number, // in minutes
    required: [true, 'Duration is required'],
    min: [1, 'Duration must be at least 1 minute']
  },
  status: {
    type: String,
    enum: ['Scheduled', 'Live', 'Completed', 'Cancelled'],
    default: 'Scheduled'
  },
  // Live session details
  liveStreamUrl: {
    type: String,
    default: null
  },
  liveStreamKey: {
    type: String,
    default: null
  },
  // Recorded lecture details
  recordedVideoUrl: {
    type: String,
    default: null
  },
  recordedVideoKey: {
    type: String,
    default: null
  },
  recordingDuration: {
    type: Number, // in minutes
    default: 0
  },
  // Additional materials
  materials: [{
    title: {
      type: String,
      required: true
    },
    type: {
      type: String,
      enum: ['PDF', 'Document', 'Link', 'Other'],
      required: true
    },
    url: {
      type: String,
      required: true
    },
    fileName: {
      type: String,
      default: null
    },
    fileSize: {
      type: Number,
      default: 0
    }
  }],
  // Attendance tracking
  attendance: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    },
    leftAt: {
      type: Date,
      default: null
    },
    duration: {
      type: Number, // in minutes
      default: 0
    }
  }],
  // Lecture notes/transcript
  notes: {
    type: String,
    default: ''
  },
  // Q&A or chat messages
  qaMessages: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    message: {
      type: String,
      required: true,
      maxlength: [500, 'Message cannot be more than 500 characters']
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    isAnswered: {
      type: Boolean,
      default: false
    },
    answer: {
      type: String,
      default: null
    },
    answeredAt: {
      type: Date,
      default: null
    }
  }]
}, {
  timestamps: true
});

// Index for efficient queries
liveSessionLectureSchema.index({ liveSession: 1, dayNumber: 1 });
liveSessionLectureSchema.index({ liveSession: 1, scheduledDate: 1 });

// Virtual for attendance count
liveSessionLectureSchema.virtual('attendanceCount').get(function() {
  return this.attendance ? this.attendance.length : 0;
});

// Virtual for Q&A count
liveSessionLectureSchema.virtual('qaCount').get(function() {
  return this.qaMessages ? this.qaMessages.length : 0;
});

// Virtual for unanswered Q&A count
liveSessionLectureSchema.virtual('unansweredQaCount').get(function() {
  if (!this.qaMessages) return 0;
  return this.qaMessages.filter(qa => !qa.isAnswered).length;
});

// Method to check if student can access this lecture
liveSessionLectureSchema.methods.canStudentAccess = function(studentId, enrollmentDate) {
  // Student can only access lectures from their enrollment date onwards
  const enrollmentDateOnly = new Date(enrollmentDate);
  enrollmentDateOnly.setHours(0, 0, 0, 0);
  
  const lectureDateOnly = new Date(this.scheduledDate);
  lectureDateOnly.setHours(0, 0, 0, 0);
  
  return lectureDateOnly >= enrollmentDateOnly;
};

// Method to get student's attendance for this lecture
liveSessionLectureSchema.methods.getStudentAttendance = function(studentId) {
  return this.attendance.find(att => att.student.toString() === studentId.toString());
};

// Method to mark student attendance
liveSessionLectureSchema.methods.markAttendance = function(studentId) {
  const existingAttendance = this.getStudentAttendance(studentId);
  
  if (existingAttendance) {
    // Update existing attendance
    existingAttendance.leftAt = new Date();
    if (existingAttendance.joinedAt) {
      existingAttendance.duration = Math.floor((existingAttendance.leftAt - existingAttendance.joinedAt) / (1000 * 60));
    }
  } else {
    // Add new attendance
    this.attendance.push({
      student: studentId,
      joinedAt: new Date()
    });
  }
  
  return this.save();
};

// Ensure virtuals are included in JSON
liveSessionLectureSchema.set('toJSON', { virtuals: true });
liveSessionLectureSchema.set('toObject', { virtuals: true });

export default mongoose.model('LiveSessionLecture', liveSessionLectureSchema);
