import express from 'express';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import Chapter from '../models/Chapter.js';
import User from '../models/User.js';
import Enrollment from '../models/Enrollment.js';
import AccessGrant from '../models/AccessGrant.js';
import { protect, authorize } from '../middleware/auth.js';
import { checkAccessGrant } from '../utils/accessGrantHelper.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

// Configure AWS S3
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'eu-north-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

// @desc    Get PDF content (Proxy to bypass CORS/Auth)
// @route   GET /api/student-chapters/:chapterId/pdfs/:pdfId/content
// @access  Private/Student
router.get('/:chapterId/pdfs/:pdfId/content', async (req, res) => {
  try {
    const { chapterId, pdfId } = req.params;

    // 1. Fetch chapter
    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).send('Chapter not found');
    }

    // 2. Verify Access
    const user = await User.findById(req.user.id);
    const isEnrolled = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === chapter.course.toString()
    );

    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: chapter.course.toString(),
      status: 'approved'
    });

    const isEnrolledWithApproval = isEnrolled || !!approvedEnrollment;

    if (isEnrolledWithApproval) {
      // Check restrictions
      const restrictions = await AccessGrant.find({
        user: req.user.id,
        course: chapter.course.toString()
      });

      const isRestricted = restrictions.some(g => {
        if (!g || !g.level) return false;
        if (g.level === 'course') return true;
        if (g.level === 'part' && chapter.part && String(g.part) === String(chapter.part)) return true;
        if (g.level === 'topic' && chapter.topic && String(g.topic) === String(chapter.topic)) return true;
        if (g.level === 'chapter' && String(g.chapter) === chapter._id.toString()) return true;
        return false;
      });

      if (isRestricted) return res.status(403).send('Access restricted');
    } else {
      // Check access grant
      const hasAccessGrant = await checkAccessGrant(
        req.user.id,
        chapter.course.toString(),
        chapter.part?.toString(),
        chapter.topic?.toString(),
        chapter._id.toString()
      );

      if (!hasAccessGrant) return res.status(403).send('Access denied');
    }

    // 3. Find PDF
    const pdf = chapter.pdfFiles.id(pdfId);
    if (!pdf) return res.status(404).send('PDF not found');

    // 4. Extract Key and Fetch from S3
    const pdfUrl = typeof pdf.url === 'string' ? pdf.url : '';
    let key = '';

    if (pdfUrl.includes('.amazonaws.com/')) {
      key = pdfUrl.split('.amazonaws.com/')[1];
    } else {
      key = pdfUrl;
    }
    key = decodeURIComponent(key);

    const bucketName = process.env.AWS_S3_BUCKET_NAME || 'rahmafit-storage';

    if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
      if (/^https?:\/\//i.test(pdfUrl)) {
        return res.redirect(pdfUrl);
      }
      return res.status(500).send('PDF storage credentials are not configured');
    }

    try {
      const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key
      });

      const response = await s3Client.send(command);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${pdf.fileName || 'document.pdf'}"`);

      response.Body.pipe(res);
    } catch (s3Error) {
      console.error('S3 PDF fetch failed, falling back to direct URL:', s3Error);

      if (/^https?:\/\//i.test(pdfUrl)) {
        return res.redirect(pdfUrl);
      }

      return res.status(500).send('Error fetching PDF');
    }

  } catch (error) {
    console.error('Error fetching PDF:', error);
    res.status(500).send('Error fetching PDF');
  }
});

// @desc    Get chapters by course for enrolled students
// @route   GET /api/student-chapters/course/:courseId
// @access  Private/Student
router.get('/course/:courseId', async (req, res) => {
  try {
    const { courseId } = req.params;

    console.log('Student chapters request for course:', courseId);

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolledInUser = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === courseId
    );

    // Also check if there's an approved enrollment request
    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: courseId,
      status: 'approved'
    });

    const isEnrolled = isEnrolledInUser || !!approvedEnrollment;

    // Check if user has access grant for the course
    const hasAccessGrant = await checkAccessGrant(req.user.id, courseId);

    console.log('Enrollment and access check completed', { isEnrolled, hasAccessGrant });

    if (!isEnrolled && !hasAccessGrant) {
      return res.status(403).json({
        success: false,
        message: 'You must be enrolled in this course or have access granted to view chapters'
      });
    }

    let chapters = await Chapter.find({
      course: courseId,
      isPublished: true
    })
      .sort({ order: 1 })
      .populate('part', '_id')
      .populate('topic', '_id')
      .populate({
        path: 'videos',
        match: { isPublished: true },
        select: 'title description duration thumbnailUrl order isPublished cloudinaryUrl'
      })
      .populate({
        path: 'quizzes',
        match: { isPublished: true },
        select: 'title description timeLimit passingScore maxAttempts totalQuestions order isPublished'
      })
      .select('title description course order videos quizzes pdfFiles isPublished part topic');

    // Calculate counts for each chapter (filter out null populated items)
    chapters = chapters.map(chapter => {
      const chapterObj = chapter.toObject();
      const publishedVideos = (chapterObj.videos || []).filter(v => v && v.isPublished !== false);
      const publishedQuizzes = (chapterObj.quizzes || []).filter(q => q && q.isPublished !== false);
      const pdfFiles = chapterObj.pdfFiles || [];

      return {
        ...chapterObj,
        totalVideos: publishedVideos.length,
        totalQuizzes: publishedQuizzes.length,
        totalPdfs: pdfFiles.length,
        videos: publishedVideos,
        quizzes: publishedQuizzes
      };
    });

    console.log('Found chapters:', chapters.length);

    // If user has access grant (not full course enrollment), filter chapters based on grants
    if (hasAccessGrant && !isEnrolled) {
      const filteredChapters = [];
      for (const chapter of chapters) {
        const chapterAccess = await checkAccessGrant(
          req.user.id,
          courseId,
          chapter.part?._id?.toString(),
          chapter.topic?._id?.toString(),
          chapter._id.toString()
        );
        if (chapterAccess) {
          filteredChapters.push(chapter);
        }
      }
      chapters = filteredChapters;
      console.log('Filtered chapters based on access grants:', chapters.length);
    }

    res.json({
      success: true,
      data: chapters
    });
  } catch (error) {
    console.error('Get chapters by course error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapters'
    });
  }
});

// @desc    Get single chapter for enrolled students
// @route   GET /api/student-chapters/:id
// @access  Private/Student
router.get('/:id', async (req, res) => {
  try {
    const chapter = await Chapter.findById(req.params.id)
      .populate('course', 'title')
      .populate('part', '_id')
      .populate('topic', '_id')
      .populate({
        path: 'videos',
        select: 'title description duration thumbnailUrl order isPublished cloudinaryUrl videoUrl'
      })
      .populate({
        path: 'quizzes',
        select: 'title description timeLimit passingScore maxAttempts order isPublished questions'
      });

    if (!chapter) {
      return res.status(404).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Check if user is enrolled in the course
    const user = await User.findById(req.user.id);
    const isEnrolled = user.enrolledCourses.some(enrollment =>
      enrollment.course.toString() === chapter.course._id.toString()
    );

    // Also check if there's an approved enrollment request
    const approvedEnrollment = await Enrollment.findOne({
      student: req.user.id,
      course: chapter.course._id.toString(),
      status: 'approved'
    });

    const isEnrolledWithApproval = isEnrolled || !!approvedEnrollment;

    // If enrolled, check for restrictions (not grants)
    // Restriction-based access: enrolled = full access by default, unless restricted
    if (isEnrolledWithApproval) {
      // Check if there's a restriction that blocks this chapter
      const restrictions = await AccessGrant.find({
        user: req.user.id,
        course: chapter.course._id.toString()
      });

      // Check if any restriction blocks this chapter
      const isRestricted = restrictions.some(g => {
        if (!g || !g.level) return false;

        // Course-level restriction blocks everything
        if (g.level === 'course') return true;

        // Part-level restriction blocks all in that part
        if (g.level === 'part' && chapter.part && String(g.part) === String(chapter.part)) {
          return true;
        }

        // Topic-level restriction blocks all in that topic
        if (g.level === 'topic' && chapter.topic && String(g.topic) === String(chapter.topic)) {
          return true;
        }

        // Chapter-level restriction blocks this specific chapter
        if (g.level === 'chapter' && String(g.chapter) === chapter._id.toString()) {
          return true;
        }

        return false;
      });

      if (isRestricted) {
        return res.status(403).json({
          success: false,
          message: 'Your access to this chapter has been restricted by admin'
        });
      }

      // If enrolled and not restricted, allow access (even if not published)
      // Only check publication if not enrolled
      if (!chapter.isPublished) {
        // Allow access for enrolled students even if unpublished (admin might be testing)
        // But you can add a check here if you want to enforce published status
      }
    } else {
      // Not enrolled - must be published and have access grant
      if (!chapter.isPublished) {
        return res.status(403).json({
          success: false,
          message: 'Chapter is not available'
        });
      }

      // Check if user has access grant for this specific chapter (old grant-based logic)
      const hasAccessGrant = await checkAccessGrant(
        req.user.id,
        chapter.course._id.toString(),
        chapter.part?.toString(),
        chapter.topic?.toString(),
        chapter._id.toString()
      );

      if (!hasAccessGrant) {
        return res.status(403).json({
          success: false,
          message: 'You must be enrolled in this course or have access granted to view this chapter'
        });
      }
    }

    res.json({
      success: true,
      data: chapter
    });
  } catch (error) {
    console.error('Get chapter for student error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching chapter'
    });
  }
});

export default router;
