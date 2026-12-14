import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Course from '../models/Course.js';
import Part from '../models/Part.js';
import Topic from '../models/Topic.js';
import Chapter from '../models/Chapter.js';
import Video from '../models/Video.js';

// Configure dotenv
dotenv.config();

// Connect to database
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/student-lms');
    console.log('✅ Connected to MongoDB');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error);
    process.exit(1);
  }
};

const createSampleCourseStructure = async () => {
  try {
    console.log('🚀 Creating sample course structure...');

    // Create the main course
    const course = await Course.create({
      title: 'SQE1 Preparation',
      description: 'Comprehensive preparation for the Solicitors Qualifying Examination Part 1',
      category: 'Legal Education',
      instructor: 'Legal Education Institute',
      price: 299.99,
      level: 'Advanced',
      status: 'Published',
      duration: 1200, // 20 hours
      tags: ['SQE', 'Legal', 'Solicitors', 'Examination'],
      requirements: ['Law degree or equivalent', 'Basic understanding of English law'],
      whatYouWillLearn: [
        'Core legal knowledge areas',
        'Practical legal skills',
        'Examination techniques',
        'Professional conduct'
      ]
    });

    console.log('✅ Course created:', course.title);

    // Create Part 1: Functioning Legal Knowledge 1
    const part1 = await Part.create({
      title: 'FLK1: Functioning Legal Knowledge 1',
      description: 'Core legal knowledge covering business law, contracts, and legal systems',
      course: course._id,
      order: 1,
      isPublished: true,
      duration: 600
    });

    // Create Part 2: Functioning Legal Knowledge 2
    const part2 = await Part.create({
      title: 'FLK2: Functioning Legal Knowledge 2',
      description: 'Advanced legal knowledge covering property, wills, and criminal law',
      course: course._id,
      order: 2,
      isPublished: true,
      duration: 600
    });

    console.log('✅ Parts created');

    // Add parts to course
    await Course.findByIdAndUpdate(course._id, {
      $push: { parts: { $each: [part1._id, part2._id] } }
    });

    // Create topics for Part 1
    const part1Topics = [
      { title: 'Business Law & Practice', description: 'Understanding business structures and corporate law' },
      { title: 'Contract Law', description: 'Principles of contract formation and enforcement' },
      { title: 'Legal System of England & Wales', description: 'Overview of the English legal system' },
      { title: 'EU Law', description: 'European Union law and its impact on UK law' },
      { title: 'Dispute Resolution', description: 'Methods of resolving legal disputes' },
      { title: 'Tort Law', description: 'Civil wrongs and liability' },
      { title: 'Constitutional & Administrative Law', description: 'Government structure and administrative processes' },
      { title: 'Legal Services', description: 'Professional legal services and regulation' }
    ];

    const createdPart1Topics = [];
    for (let i = 0; i < part1Topics.length; i++) {
      const topic = await Topic.create({
        title: part1Topics[i].title,
        description: part1Topics[i].description,
        course: course._id,
        part: part1._id,
        order: i + 1,
        isPublished: true,
        duration: 75
      });
      createdPart1Topics.push(topic);
    }

    // Create topics for Part 2
    const part2Topics = [
      { title: 'Property Practice', description: 'Real estate law and property transactions' },
      { title: 'Solicitors\' Accounts', description: 'Financial management and accounting for solicitors' },
      { title: 'Laws', description: 'General legal principles and statutes' },
      { title: 'Wills & Administration of Estates', description: 'Estate planning and probate law' },
      { title: 'Land Law', description: 'Property rights and land ownership' },
      { title: 'Criminal Law & Practice', description: 'Criminal justice system and procedures' }
    ];

    const createdPart2Topics = [];
    for (let i = 0; i < part2Topics.length; i++) {
      const topic = await Topic.create({
        title: part2Topics[i].title,
        description: part2Topics[i].description,
        course: course._id,
        part: part2._id,
        order: i + 1,
        isPublished: true,
        duration: 100
      });
      createdPart2Topics.push(topic);
    }

    console.log('✅ Topics created');

    // Add topics to parts
    await Part.findByIdAndUpdate(part1._id, {
      $push: { topics: { $each: createdPart1Topics.map(t => t._id) } }
    });

    await Part.findByIdAndUpdate(part2._id, {
      $push: { topics: { $each: createdPart2Topics.map(t => t._id) } }
    });

    // Create sample chapters for each topic (simplified - just 2 chapters per topic)
    const allTopics = [...createdPart1Topics, ...createdPart2Topics];
    
    for (const topic of allTopics) {
      // Create exactly 2 chapters per topic
      for (let i = 0; i < 2; i++) {
        const chapter = await Chapter.create({
          title: `${topic.title} - Chapter ${i + 1}`,
          description: `Detailed coverage of ${topic.title} concepts and applications`,
          course: course._id,
          part: topic.part,
          topic: topic._id,
          order: i + 1,
          isPublished: true,
          duration: Math.floor(topic.duration / 2)
        });

        // Add chapter to topic
        await Topic.findByIdAndUpdate(topic._id, {
          $push: { chapters: chapter._id }
        });

        // Create exactly 2 videos per chapter
        for (let j = 0; j < 2; j++) {
          const video = await Video.create({
            title: `${chapter.title} - Video ${j + 1}`,
            description: `Educational video covering key concepts in ${chapter.title}`,
            course: course._id,
            part: topic.part,
            topic: topic._id,
            chapter: chapter._id,
            cloudinaryPublicId: `sample_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            cloudinaryUrl: 'https://res.cloudinary.com/demo/video/upload/v1234567890/sample_video.mp4',
            duration: Math.floor(Math.random() * 1800) + 300, // 5-35 minutes
            fileSize: Math.floor(Math.random() * 100000000) + 10000000, // 10-110 MB
            format: 'mp4',
            thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/v1234567890/sample_thumbnail.jpg',
            order: j + 1,
            uploadedBy: new mongoose.Types.ObjectId(), // Dummy user ID
            isPublished: true,
            views: Math.floor(Math.random() * 1000)
          });

          // Add video to chapter
          await Chapter.findByIdAndUpdate(chapter._id, {
            $push: { videos: video._id }
          });
        }
      }
    }

    console.log('✅ Chapters and videos created');

    console.log('🎉 Sample course structure created successfully!');
    console.log(`📚 Course: ${course.title}`);
    console.log(`📁 Parts: ${part1.title}, ${part2.title}`);
    console.log(`📄 Topics: ${allTopics.length} topics created`);
    console.log(`📖 Chapters: 2 chapters per topic`);
    console.log(`🎥 Videos: 2 videos per chapter`);

  } catch (error) {
    console.error('❌ Error creating sample course structure:', error);
  }
};

const main = async () => {
  await connectDB();
  await createSampleCourseStructure();
  await mongoose.connection.close();
  console.log('✅ Database connection closed');
};

main().catch(console.error);