import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Course title is required'],
    trim: true,
    maxlength: [100, 'Title cannot be more than 100 characters']
  },
  description: {
    type: String,
    default: '',
    maxlength: [1000, 'Description cannot be more than 1000 characters']
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    
  },
  instructor: {
    type: String,
    trim: true,
    default: ''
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
  status: {
    type: String,
    enum: ['Draft', 'Published', 'Archived'],
    default: 'Draft'
  },
  level: {
    type: String,
    enum: ['Beginner', 'Intermediate', 'Advanced'],
    default: 'Beginner'
  },
  duration: {
    type: Number, // in minutes
    default: 0
  },
  parts: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Part'
  }],
  enrolledStudents: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    enrolledAt: {
      type: Date,
      default: Date.now
    }
  }],
  rating: {
    average: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },
    count: {
      type: Number,
      default: 0
    }
  },
  tags: [{
    type: String,
    trim: true
  }],
  requirements: [{
    type: String,
    trim: true
  }],
  whatYouWillLearn: [{
    type: String,
    trim: true
  }]
}, {
  timestamps: true
});

// Virtual for total students
courseSchema.virtual('totalStudents').get(function() {
  return this.enrolledStudents ? this.enrolledStudents.length : 0;
});

// Virtual for total videos
courseSchema.virtual('totalVideos').get(function() {
  if (!this.parts) return 0;
  return this.parts.reduce((total, part) => {
    if (!part.topics) return total;
    return total + part.topics.reduce((topicTotal, topic) => {
      if (!topic.chapters) return topicTotal;
      return topicTotal + topic.chapters.reduce((chapterTotal, chapter) => {
        return chapterTotal + (chapter.videos ? chapter.videos.length : 0);
      }, 0);
    }, 0);
  }, 0);
});

// Virtual for total quizzes
courseSchema.virtual('totalQuizzes').get(function() {
  if (!this.parts) return 0;
  return this.parts.reduce((total, part) => {
    if (!part.topics) return total;
    return total + part.topics.reduce((topicTotal, topic) => {
      if (!topic.chapters) return topicTotal;
      return topicTotal + topic.chapters.reduce((chapterTotal, chapter) => {
        return chapterTotal + (chapter.quizzes ? chapter.quizzes.length : 0);
      }, 0);
    }, 0);
  }, 0);
});

// Virtual for total PDF files
courseSchema.virtual('totalPdfs').get(function() {
  if (!this.parts) return 0;
  return this.parts.reduce((total, part) => {
    if (!part.topics) return total;
    return total + part.topics.reduce((topicTotal, topic) => {
      if (!topic.chapters) return topicTotal;
      return topicTotal + topic.chapters.reduce((chapterTotal, chapter) => {
        return chapterTotal + (chapter.pdfFiles ? chapter.pdfFiles.length : 0);
      }, 0);
    }, 0);
  }, 0);
});

// Ensure virtuals are included in JSON
courseSchema.set('toJSON', { virtuals: true });
courseSchema.set('toObject', { virtuals: true });

export default mongoose.model('Course', courseSchema);
