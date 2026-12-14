import mongoose from 'mongoose';

const liveSessionEnrollmentSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Student reference is required']
  },
  liveSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LiveSession',
    required: [true, 'Live session reference is required']
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
    default: 'pending'
  },
  enrollmentDate: {
    type: Date,
    required: [true, 'Enrollment date is required'],
    default: Date.now
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'completed', 'failed', 'refunded'],
    default: 'pending'
  },
  paymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment',
    default: null
  },
  amount: {
    type: Number,
    required: [true, 'Amount is required'],
    min: [0, 'Amount cannot be negative']
  },
  // Access control - student can only access lectures from this date onwards
  accessStartDate: {
    type: Date,
    required: [true, 'Access start date is required'],
    default: Date.now
  },
  // Attendance tracking
  attendance: [{
    lecture: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LiveSessionLecture'
    },
    attended: {
      type: Boolean,
      default: false
    },
    joinedAt: {
      type: Date,
      default: null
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
  // Progress tracking
  progress: {
    totalLectures: {
      type: Number,
      default: 0
    },
    attendedLectures: {
      type: Number,
      default: 0
    },
    completedLectures: {
      type: Number,
      default: 0
    },
    lastAccessedAt: {
      type: Date,
      default: null
    }
  },
  // Notes and feedback
  notes: {
    type: String,
    maxlength: [1000, 'Notes cannot be more than 1000 characters'],
    default: ''
  },
  // Cancellation details
  cancelledAt: {
    type: Date,
    default: null
  },
  cancellationReason: {
    type: String,
    maxlength: [500, 'Cancellation reason cannot be more than 500 characters'],
    default: null
  },
  // Refund details
  refundedAt: {
    type: Date,
    default: null
  },
  refundAmount: {
    type: Number,
    default: 0
  },
  refundReason: {
    type: String,
    maxlength: [500, 'Refund reason cannot be more than 500 characters'],
    default: null
  }
}, {
  timestamps: true
});

// Index to prevent duplicate enrollments
liveSessionEnrollmentSchema.index({ student: 1, liveSession: 1 }, { unique: true });

// Virtual for attendance percentage
liveSessionEnrollmentSchema.virtual('attendancePercentage').get(function() {
  if (this.progress.totalLectures === 0) return 0;
  return Math.round((this.progress.attendedLectures / this.progress.totalLectures) * 100);
});

// Virtual for completion percentage
liveSessionEnrollmentSchema.virtual('completionPercentage').get(function() {
  if (this.progress.totalLectures === 0) return 0;
  return Math.round((this.progress.completedLectures / this.progress.totalLectures) * 100);
});

// Method to check if student can access a specific lecture
liveSessionEnrollmentSchema.methods.canAccessLecture = function(lectureDate) {
  const accessStartDateOnly = new Date(this.accessStartDate);
  accessStartDateOnly.setHours(0, 0, 0, 0);
  
  const lectureDateOnly = new Date(lectureDate);
  lectureDateOnly.setHours(0, 0, 0, 0);
  
  return lectureDateOnly >= accessStartDateOnly;
};

// Method to mark attendance for a lecture
liveSessionEnrollmentSchema.methods.markAttendance = function(lectureId, attended = true, duration = 0) {
  const existingAttendance = this.attendance.find(att => att.lecture.toString() === lectureId.toString());
  
  if (existingAttendance) {
    // Update existing attendance
    existingAttendance.attended = attended;
    existingAttendance.duration = duration;
    if (attended) {
      existingAttendance.joinedAt = new Date();
    } else {
      existingAttendance.leftAt = new Date();
    }
  } else {
    // Add new attendance record
    this.attendance.push({
      lecture: lectureId,
      attended: attended,
      duration: duration,
      joinedAt: attended ? new Date() : null,
      leftAt: !attended ? new Date() : null
    });
  }
  
  // Update progress
  this.updateProgress();
  
  return this.save();
};

// Method to update progress statistics
liveSessionEnrollmentSchema.methods.updateProgress = function() {
  const attendedCount = this.attendance.filter(att => att.attended).length;
  const completedCount = this.attendance.filter(att => att.attended && att.duration > 0).length;
  
  this.progress.attendedLectures = attendedCount;
  this.progress.completedLectures = completedCount;
  this.progress.lastAccessedAt = new Date();
  
  return this;
};

// Method to get attendance for a specific lecture
liveSessionEnrollmentSchema.methods.getLectureAttendance = function(lectureId) {
  return this.attendance.find(att => att.lecture.toString() === lectureId.toString());
};

// Pre-save middleware to update progress
liveSessionEnrollmentSchema.pre('save', function(next) {
  if (this.isModified('attendance')) {
    this.updateProgress();
  }
  next();
});

// Ensure virtuals are included in JSON
liveSessionEnrollmentSchema.set('toJSON', { virtuals: true });
liveSessionEnrollmentSchema.set('toObject', { virtuals: true });

export default mongoose.model('LiveSessionEnrollment', liveSessionEnrollmentSchema);
