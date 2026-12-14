import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Payment from '../models/Payment.js';
import connectDB from '../config/database.js';

// Configure dotenv
dotenv.config();

// Dummy student data
const dummyStudents = [
  {
    name: 'John Smith',
    email: 'john.smith@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Sarah Johnson',
    email: 'sarah.johnson@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Michael Brown',
    email: 'michael.brown@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Emily Davis',
    email: 'emily.davis@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'David Wilson',
    email: 'david.wilson@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Lisa Anderson',
    email: 'lisa.anderson@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Robert Taylor',
    email: 'robert.taylor@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Jennifer Martinez',
    email: 'jennifer.martinez@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Christopher Lee',
    email: 'christopher.lee@email.com',
    password: 'password123',
    role: 'student'
  },
  {
    name: 'Amanda Garcia',
    email: 'amanda.garcia@email.com',
    password: 'password123',
    role: 'student'
  }
];

// Dummy course data
const dummyCourses = [
  {
    title: 'Complete Web Development Bootcamp',
    description: 'Learn full-stack web development with HTML, CSS, JavaScript, React, Node.js, and MongoDB.',
    category: 'Web Development',
    instructor: 'Dr. Alex Thompson',
    price: 299.99,
    status: 'Published',
    level: 'Beginner',
    duration: 2400,
    tags: ['HTML', 'CSS', 'JavaScript', 'React', 'Node.js'],
    requirements: ['Basic computer skills', 'Internet connection'],
    whatYouWillLearn: ['Build responsive websites', 'Create web applications', 'Deploy to production']
  },
  {
    title: 'Advanced Python Programming',
    description: 'Master Python programming with advanced concepts, data structures, and algorithms.',
    category: 'Programming',
    instructor: 'Prof. Maria Rodriguez',
    price: 199.99,
    status: 'Published',
    level: 'Advanced',
    duration: 1800,
    tags: ['Python', 'Algorithms', 'Data Structures', 'OOP'],
    requirements: ['Basic Python knowledge', 'Computer with Python installed'],
    whatYouWillLearn: ['Advanced Python concepts', 'Algorithm design', 'Performance optimization']
  },
  {
    title: 'Digital Marketing Mastery',
    description: 'Comprehensive course covering SEO, social media marketing, and digital advertising.',
    category: 'Marketing',
    instructor: 'Sarah Chen',
    price: 149.99,
    status: 'Published',
    level: 'Intermediate',
    duration: 1200,
    tags: ['SEO', 'Social Media', 'Google Ads', 'Analytics'],
    requirements: ['Basic computer skills', 'Internet connection'],
    whatYouWillLearn: ['SEO optimization', 'Social media strategies', 'Paid advertising']
  },
  {
    title: 'Data Science with Machine Learning',
    description: 'Learn data analysis, visualization, and machine learning algorithms using Python and R.',
    category: 'Data Science',
    instructor: 'Dr. James Wilson',
    price: 399.99,
    status: 'Published',
    level: 'Advanced',
    duration: 3000,
    tags: ['Python', 'R', 'Machine Learning', 'Statistics', 'Data Visualization'],
    requirements: ['Basic programming knowledge', 'Statistics background'],
    whatYouWillLearn: ['Data analysis', 'Machine learning models', 'Data visualization']
  },
  {
    title: 'UI/UX Design Fundamentals',
    description: 'Master user interface and user experience design principles and tools.',
    category: 'Design',
    instructor: 'Emma Thompson',
    price: 179.99,
    status: 'Published',
    level: 'Beginner',
    duration: 1500,
    tags: ['Figma', 'Adobe XD', 'User Research', 'Prototyping'],
    requirements: ['Design software access', 'Creative mindset'],
    whatYouWillLearn: ['Design principles', 'User research', 'Prototyping tools']
  },
  {
    title: 'Mobile App Development with React Native',
    description: 'Build cross-platform mobile applications using React Native framework.',
    category: 'Mobile Development',
    instructor: 'Alex Kumar',
    price: 249.99,
    status: 'Published',
    level: 'Intermediate',
    duration: 2000,
    tags: ['React Native', 'JavaScript', 'Mobile Development', 'iOS', 'Android'],
    requirements: ['JavaScript knowledge', 'React basics'],
    whatYouWillLearn: ['Mobile app development', 'Cross-platform solutions', 'App deployment']
  }
];

// Payment statuses and their probabilities
const paymentStatuses = [
  { status: 'succeeded', probability: 0.75 },
  { status: 'failed', probability: 0.10 },
  { status: 'pending', probability: 0.10 },
  { status: 'canceled', probability: 0.05 }
];

// Currencies
const currencies = ['usd', 'eur', 'gbp'];

// Generate random payment intent ID
const generatePaymentIntentId = () => {
  return `pi_${Math.random().toString(36).substr(2, 9)}_${Date.now()}`;
};

// Generate random session ID
const generateSessionId = () => {
  return `cs_${Math.random().toString(36).substr(2, 9)}_${Date.now()}`;
};

// Get random status based on probability
const getRandomStatus = () => {
  const random = Math.random();
  let cumulative = 0;
  
  for (const statusData of paymentStatuses) {
    cumulative += statusData.probability;
    if (random <= cumulative) {
      return statusData.status;
    }
  }
  
  return 'succeeded'; // fallback
};

// Generate random date within last 6 months
const getRandomDate = () => {
  const now = new Date();
  const sixMonthsAgo = new Date(now.getTime() - (6 * 30 * 24 * 60 * 60 * 1000));
  const randomTime = sixMonthsAgo.getTime() + Math.random() * (now.getTime() - sixMonthsAgo.getTime());
  return new Date(randomTime);
};

const seedPayments = async () => {
  try {
    // Connect to database
    await connectDB();
    
    console.log('🔄 Seeding payment data...');
    
    // Clear existing payments
    await Payment.deleteMany({});
    console.log('🗑️  Cleared existing payments');
    
    // Create or get students
    const students = [];
    for (const studentData of dummyStudents) {
      let student = await User.findOne({ email: studentData.email });
      if (!student) {
        student = new User(studentData);
        await student.save();
        console.log(`✅ Created student: ${studentData.email}`);
      } else {
        console.log(`⚠️  Student already exists: ${studentData.email}`);
      }
      students.push(student);
    }
    
    // Create or get courses
    const courses = [];
    for (const courseData of dummyCourses) {
      let course = await Course.findOne({ title: courseData.title });
      if (!course) {
        course = new Course(courseData);
        await course.save();
        console.log(`✅ Created course: ${courseData.title}`);
      } else {
        console.log(`⚠️  Course already exists: ${courseData.title}`);
      }
      courses.push(course);
    }
    
    // Generate payments
    const payments = [];
    const numPayments = 50; // Generate 50 payments
    
    for (let i = 0; i < numPayments; i++) {
      const student = students[Math.floor(Math.random() * students.length)];
      const course = courses[Math.floor(Math.random() * courses.length)];
      const status = getRandomStatus();
      const currency = currencies[Math.floor(Math.random() * currencies.length)];
      const createdAt = getRandomDate();
      
      // Calculate paidAt based on status
      let paidAt = null;
      if (status === 'succeeded') {
        // Paid within 1 hour of creation
        paidAt = new Date(createdAt.getTime() + Math.random() * 60 * 60 * 1000);
      }
      
      const payment = {
        student: student._id,
        course: course._id,
        amount: course.price,
        currency: currency,
        stripePaymentIntentId: generatePaymentIntentId(),
        stripeSessionId: Math.random() > 0.3 ? generateSessionId() : null,
        status: status,
        paymentMethod: 'card',
        metadata: {
          source: 'seeder',
          test: true
        },
        receiptUrl: status === 'succeeded' ? `https://pay.stripe.com/receipts/${generatePaymentIntentId()}` : null,
        paidAt: paidAt,
        failureReason: status === 'failed' ? 'insufficient_funds' : null,
        createdAt: createdAt,
        updatedAt: createdAt
      };
      
      payments.push(payment);
    }
    
    // Insert payments
    await Payment.insertMany(payments);
    console.log(`✅ Created ${payments.length} payments`);
    
    // Display summary
    const statusCounts = {};
    payments.forEach(payment => {
      statusCounts[payment.status] = (statusCounts[payment.status] || 0) + 1;
    });
    
    console.log('\n📊 Payment Summary:');
    Object.entries(statusCounts).forEach(([status, count]) => {
      console.log(`   ${status}: ${count} payments`);
    });
    
    const totalRevenue = payments
      .filter(p => p.status === 'succeeded')
      .reduce((sum, p) => sum + p.amount, 0);
    
    console.log(`\n💰 Total Revenue: $${totalRevenue.toFixed(2)}`);
    console.log(`📈 Average Payment: $${(totalRevenue / statusCounts.succeeded).toFixed(2)}`);
    
    console.log('\n✅ Payment seeding completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding payments:', error.message);
    process.exit(1);
  }
};

// Run the seeder
seedPayments();
