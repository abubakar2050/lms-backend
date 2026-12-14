import './loadEnv.js';
import dns from 'dns';
import os from 'os';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

// IPv4-first DNS — fixes Atlas SRV resolution on Windows
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}
dns.setServers(['8.8.8.8', '8.8.4.4']);

// Import database connection
import connectDB from './config/database.js';

// Import models to register them with Mongoose
import './models/User.js';
import './models/Course.js';
import './models/Part.js';
import './models/Topic.js';
import './models/Chapter.js';
import './models/Video.js';
import './models/Quiz.js';
import './models/Enrollment.js';
import './models/QuizResult.js';
import './models/Progress.js';
import './models/VideoProgress.js';
import './models/Category.js';
import './models/Payment.js';
import './models/LiveSession.js';
import './models/LiveSessionLecture.js';
import './models/LiveSessionEnrollment.js';
import './models/AccessGrant.js';
import './models/PromoCode.js';
import './models/AccessControl.js';
import './models/Issue.js';

// Import routes
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import courseRoutes from './routes/courses.js';
import partRoutes from './routes/parts.js';
import topicRoutes from './routes/topics.js';
import chapterRoutes from './routes/chapters.js';
import videoRoutes from './routes/videos.js';
import quizRoutes from './routes/quizzes.js';
import quizResultRoutes from './routes/quizResults.js';
import studentQuizRoutes from './routes/studentQuizzes.js';
import studentChapterRoutes from './routes/studentChapters.js';
import studentCourseRoutes from './routes/studentCourses.js';
import studentRoutes from './routes/students.js';
import enrollmentRoutes from './routes/enrollments.js';
import progressRoutes from './routes/progress.js';
import videoProgressRoutes from './routes/videoProgress.js';
import categoryRoutes from './routes/categories.js';
import paymentRoutes from './routes/payments.js';
import liveSessionRoutes from './routes/liveSessions.js';
import adminLiveSessionRoutes from './routes/adminLiveSessions.js';
import accessGrantRoutes from './routes/accessGrants.js';
import promoCodeRoutes from './routes/promoCodes.js';
import accessControlRoutes from './routes/accessControl.js';
import issueRoutes from './routes/issues.js';


const app = express();

// Optimize for large file uploads
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Security middleware
app.use(helmet());

// CORS configuration
const allowedOrigins = new Set([
  'https://clienteleinstitute.com',
  'https://www.clienteleinstitute.com',
  'https://clientele-institute.vercel.app',
  'http://localhost:5173',
]);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  // Vercel preview deployments for the frontend project
  return /^https:\/\/clientele-institute[a-z0-9-]*\.vercel\.app$/i.test(origin);
};

app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, origin || true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
}));

// Note: File uploads are handled by Cloudinary, no local storage needed

app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    res.status(503).json({
      success: false,
      message: 'Database connection failed',
    });
  }
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/parts', partRoutes);
app.use('/api/topics', topicRoutes);
app.use('/api/chapters', chapterRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/quiz-results', quizResultRoutes);
app.use('/api/student-quizzes', studentQuizRoutes);
app.use('/api/student-chapters', studentChapterRoutes);
app.use('/api/student-courses', studentCourseRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/video-progress', videoProgressRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/live-sessions', liveSessionRoutes);
app.use('/api/admin/live-sessions', adminLiveSessionRoutes);
app.use('/api/access-grants', accessGrantRoutes);
app.use('/api/promo-codes', promoCodeRoutes);
app.use('/api/access-control', accessControlRoutes);
app.use('/api/issues', issueRoutes);


// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'Student LMS API is running',
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

const PORT = process.env.PORT || 5000;

const getNetworkIP = () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
};

const isVercel = process.env.VERCEL === '1';

if (!isVercel) {
  app.listen(PORT, '0.0.0.0', () => {
    const networkIP = getNetworkIP();
    console.log(`\n🎓 Student LMS API Server`);
    console.log(`🚀 Running on  : http://localhost:${PORT}`);
    console.log(`🌐 Network     : http://${networkIP}:${PORT}`);
    console.log(`📱 Frontend URL: ${process.env.FRONTEND_URL}`);
    console.log(`🌍 Environment : ${process.env.NODE_ENV || 'development'}\n`);
  });
}

export default app;