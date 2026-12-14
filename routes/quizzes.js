import express from 'express';
import Quiz from '../models/Quiz.js';
import Course from '../models/Course.js';
import Chapter from '../models/Chapter.js';
import Part from '../models/Part.js';
import Topic from '../models/Topic.js';
import User from '../models/User.js';
import { protect, adminOnly, authorize } from '../middleware/auth.js';

const router = express.Router();

// Admin routes (protected)
router.use(protect);
router.use(adminOnly);

// @desc    Get all quizzes with course and chapter details
// @route   GET /api/quizzes
// @access  Private/Admin
router.get('/', async (req, res) => {
  try {
    const { course, chapter, status } = req.query;

    let filter = {};
    if (course) filter.course = course;
    if (chapter) filter.chapter = chapter;
    if (status) filter.isPublished = status === 'Published';

    const quizzes = await Quiz.find(filter)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: quizzes,
      count: quizzes.length
    });
  } catch (error) {
    console.error('Get quizzes error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quizzes'
    });
  }
});

// @desc    Get quizzes by chapter
// @route   GET /api/quizzes/chapter/:chapterId
// @access  Private/Admin
router.get('/chapter/:chapterId', async (req, res) => {
  try {
    const { chapterId } = req.params;

    const quizzes = await Quiz.find({ chapter: chapterId })
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email')
      .sort({ order: 1, createdAt: -1 });

    res.json({
      success: true,
      data: quizzes,
      count: quizzes.length
    });
  } catch (error) {
    console.error('Get quizzes by chapter error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quizzes by chapter'
    });
  }
});

// @desc    Get single quiz
// @route   GET /api/quizzes/:id
// @access  Private/Admin
router.get('/:id', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    res.json({
      success: true,
      data: quiz
    });
  } catch (error) {
    console.error('Get quiz error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching quiz'
    });
  }
});

// @desc    Create new quiz
// @route   POST /api/quizzes
// @access  Private/Admin
router.post('/', async (req, res) => {
  try {
    const { title, description, course, chapter, part, topic, timeLimit, passingScore, maxAttempts } = req.body;

    // Validate course and chapter exist
    const courseExists = await Course.findById(course);
    if (!courseExists) {
      return res.status(400).json({
        success: false,
        message: 'Course not found'
      });
    }

    const chapterExists = await Chapter.findById(chapter);
    if (!chapterExists) {
      return res.status(400).json({
        success: false,
        message: 'Chapter not found'
      });
    }

    // Validate part and topic if provided (optional)
    if (part) {
      const partExists = await Part.findById(part);
      if (!partExists) {
        return res.status(400).json({ success: false, message: 'Part not found' });
      }
    }

    if (topic) {
      const topicExists = await Topic.findById(topic);
      if (!topicExists) {
        return res.status(400).json({ success: false, message: 'Topic not found' });
      }
    }

    const quizData = {
      title,
      description,
      course,
      chapter,
      timeLimit: timeLimit || 30,
      passingScore: passingScore || 70,
      maxAttempts: maxAttempts || 3,
      createdBy: req.user.id
    };

    // Only add part and topic if they are provided
    if (part) quizData.part = part;
    if (topic) quizData.topic = topic;

    const quiz = new Quiz(quizData);

    await quiz.save();

    // Add quiz to chapter's quizzes array
    chapterExists.quizzes.push(quiz._id);
    await chapterExists.save();

    const populatedQuiz = await Quiz.findById(quiz._id)
      .populate('course', 'title')
      .populate('part', 'title')
      .populate('topic', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    res.status(201).json({
      success: true,
      data: populatedQuiz,
      message: 'Quiz created successfully'
    });
  } catch (error) {
    console.error('Create quiz error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating quiz'
    });
  }
});

// @desc    Update quiz
// @route   PUT /api/quizzes/:id
// @access  Private/Admin
router.put('/:id', async (req, res) => {
  try {
    const { title, description, timeLimit, passingScore, maxAttempts, isPublished } = req.body;

    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    // Update fields
    if (title) quiz.title = title;
    if (description !== undefined) quiz.description = description;
    if (timeLimit) quiz.timeLimit = timeLimit;
    if (passingScore) quiz.passingScore = passingScore;
    if (maxAttempts) quiz.maxAttempts = maxAttempts;
    if (isPublished !== undefined) quiz.isPublished = isPublished;

    await quiz.save();

    const populatedQuiz = await Quiz.findById(quiz._id)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    res.json({
      success: true,
      data: populatedQuiz,
      message: 'Quiz updated successfully'
    });
  } catch (error) {
    console.error('Update quiz error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating quiz'
    });
  }
});

// @desc    Add question to quiz
// @route   POST /api/quizzes/:id/questions
// @access  Private/Admin
router.post('/:id/questions', async (req, res) => {
  try {
    const { question, type, options, correctAnswer, explanation, legalReasoning, points } = req.body;

    console.log('Received question data:', req.body);

    // Validate required fields
    if (!question || !question.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Question text is required'
      });
    }

    if (!type) {
      return res.status(400).json({
        success: false,
        message: 'Question type is required'
      });
    }

    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    const newQuestion = {
      question: question.trim(),
      type,
      options: options || [],
      correctAnswer,
      explanation: explanation || '',
      legalReasoning: legalReasoning || '',
      points: points || 1
    };

    console.log('Adding question to quiz:', newQuestion);

    quiz.questions.push(newQuestion);
    await quiz.save();

    const populatedQuiz = await Quiz.findById(quiz._id)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    res.json({
      success: true,
      data: populatedQuiz,
      message: 'Question added successfully'
    });
  } catch (error) {
    console.error('Add question error:', error);
    res.status(500).json({
      success: false,
      message: `Error adding question: ${error.message}`
    });
  }
});

// @desc    Update question in quiz
// @route   PUT /api/quizzes/:id/questions/:questionId
// @access  Private/Admin
router.put('/:id/questions/:questionId', async (req, res) => {
  try {
    const { question, type, options, correctAnswer, explanation, legalReasoning, points } = req.body;

    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    const questionIndex = quiz.questions.findIndex(q => q._id.toString() === req.params.questionId);
    if (questionIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Question not found'
      });
    }

    // Update question
    if (question) quiz.questions[questionIndex].question = question;
    if (type) quiz.questions[questionIndex].type = type;
    if (options) quiz.questions[questionIndex].options = options;
    if (correctAnswer !== undefined) quiz.questions[questionIndex].correctAnswer = correctAnswer;
    if (explanation !== undefined) quiz.questions[questionIndex].explanation = explanation;
    if (legalReasoning !== undefined) quiz.questions[questionIndex].legalReasoning = legalReasoning;
    if (points) quiz.questions[questionIndex].points = points;

    await quiz.save();

    const populatedQuiz = await Quiz.findById(quiz._id)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    res.json({
      success: true,
      data: populatedQuiz,
      message: 'Question updated successfully'
    });
  } catch (error) {
    console.error('Update question error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating question'
    });
  }
});

// @desc    Delete question from quiz
// @route   DELETE /api/quizzes/:id/questions/:questionId
// @access  Private/Admin
router.delete('/:id/questions/:questionId', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    const questionIndex = quiz.questions.findIndex(q => q._id.toString() === req.params.questionId);
    if (questionIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Question not found'
      });
    }

    quiz.questions.splice(questionIndex, 1);
    await quiz.save();

    const populatedQuiz = await Quiz.findById(quiz._id)
      .populate('course', 'title')
      .populate('chapter', 'title')
      .populate('createdBy', 'name email');

    res.json({
      success: true,
      data: populatedQuiz,
      message: 'Question deleted successfully'
    });
  } catch (error) {
    console.error('Delete question error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting question'
    });
  }
});

// @desc    Delete quiz
// @route   DELETE /api/quizzes/:id
// @access  Private/Admin
router.delete('/:id', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    // Remove quiz from chapter's quizzes array
    await Chapter.findByIdAndUpdate(quiz.chapter, {
      $pull: { quizzes: quiz._id }
    });

    await Quiz.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Quiz deleted successfully'
    });
  } catch (error) {
    console.error('Delete quiz error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting quiz'
    });
  }
});

export default router;
