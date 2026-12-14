import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [50, 'Name cannot be more than 50 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    match: [
      /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
      'Please enter a valid email'
    ]
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false // Don't include password in queries by default
  },
  role: {
    type: String,
    enum: ['student', 'admin'],
    default: 'student'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  avatar: {
    type: String,
    default: null
  },
  enrolledCourses: [{
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course'
    },
    enrolledAt: {
      type: Date,
      default: Date.now
    },
    progress: {
      type: Number,
      default: 0
    }
  }],
  enrolledLiveSessions: [{
    liveSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LiveSession'
    },
    enrolledAt: {
      type: Date,
      default: Date.now
    },
    enrollmentDate: {
      type: Date,
      required: true
    }
  }],
  completedCourses: [{
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course'
    },
    completedAt: {
      type: Date,
      default: Date.now
    }
  }],
  lastActive: {
    type: Date,
    default: Date.now
  },
  // Track distinct login IPs
  loginIps: [{
    ip: { type: String, trim: true },
    firstSeen: { type: Date, default: Date.now },
    lastSeen: { type: Date, default: Date.now },
    count: { type: Number, default: 1 }
  }],
  // Track distinct devices (browser/app installs)
  devices: [{
    deviceId: { type: String, trim: true },
    userAgent: { type: String, trim: true },
    firstSeen: { type: Date, default: Date.now },
    lastSeen: { type: Date, default: Date.now },
    count: { type: Number, default: 1 }
  }]
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) {
    return next();
  }
  
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Update last active
userSchema.methods.updateLastActive = function() {
  this.lastActive = new Date();
  return this.save();
};

// Record a login IP and return the number of distinct IPs
userSchema.methods.recordLoginIp = async function(ip) {
  if (!ip) return this.loginIps?.length || 0;
  const existing = (this.loginIps || []).find(entry => entry.ip === ip);
  if (existing) {
    existing.lastSeen = new Date();
    existing.count = (existing.count || 0) + 1;
  } else {
    if (!this.loginIps) this.loginIps = [];
    this.loginIps.push({ ip, firstSeen: new Date(), lastSeen: new Date(), count: 1 });
  }
  await this.save();
  return this.loginIps.length;
};

// Record a device and return the number of distinct devices
userSchema.methods.recordDevice = async function(deviceId, userAgent) {
  if (!deviceId) return this.devices?.length || 0;
  const list = this.devices || [];
  const existing = list.find(d => d.deviceId === deviceId);
  if (existing) {
    existing.lastSeen = new Date();
    existing.count = (existing.count || 0) + 1;
    if (userAgent) existing.userAgent = userAgent;
  } else {
    list.push({ deviceId, userAgent: userAgent || '', firstSeen: new Date(), lastSeen: new Date(), count: 1 });
  }
  this.devices = list;
  await this.save();
  return this.devices.length;
};

export default mongoose.model('User', userSchema);
