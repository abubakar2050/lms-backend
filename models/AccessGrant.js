import mongoose from 'mongoose';

const accessGrantSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  part: { type: mongoose.Schema.Types.ObjectId, ref: 'Part' },
  topic: { type: mongoose.Schema.Types.ObjectId, ref: 'Topic' },
  chapter: { type: mongoose.Schema.Types.ObjectId, ref: 'Chapter' },
  level: { type: String, enum: ['course', 'part', 'topic', 'chapter'], required: true },
  expiresAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Indexes to speed up checks
accessGrantSchema.index({ user: 1, course: 1, part: 1, topic: 1, chapter: 1 });

export default mongoose.model('AccessGrant', accessGrantSchema);





