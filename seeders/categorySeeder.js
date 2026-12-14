import mongoose from 'mongoose';
import Category from '../models/Category.js';

const defaultCategories = [
  {
    name: 'Frontend',
    description: 'Frontend development courses including HTML, CSS, JavaScript, React, Vue, and Angular',
    color: '#3B82F6',
    icon: 'Monitor',
    sortOrder: 1,
    isActive: true
  },
  {
    name: 'Backend',
    description: 'Backend development courses including Node.js, Python, Java, PHP, and database management',
    color: '#10B981',
    icon: 'Server',
    sortOrder: 2,
    isActive: true
  },
  {
    name: 'Database',
    description: 'Database management courses including SQL, NoSQL, MongoDB, PostgreSQL, and data modeling',
    color: '#F59E0B',
    icon: 'Database',
    sortOrder: 3,
    isActive: true
  },
  {
    name: 'Mobile',
    description: 'Mobile app development courses including React Native, Flutter, iOS, and Android development',
    color: '#8B5CF6',
    icon: 'Smartphone',
    sortOrder: 4,
    isActive: true
  },
  {
    name: 'DevOps',
    description: 'DevOps and deployment courses including Docker, Kubernetes, AWS, CI/CD, and infrastructure',
    color: '#EF4444',
    icon: 'Settings',
    sortOrder: 5,
    isActive: true
  },
  {
    name: 'AI/ML',
    description: 'Artificial Intelligence and Machine Learning courses including Python, TensorFlow, and data science',
    color: '#06B6D4',
    icon: 'Brain',
    sortOrder: 6,
    isActive: true
  },
  {
    name: 'Design',
    description: 'Design courses including UI/UX, graphic design, web design, and design tools',
    color: '#EC4899',
    icon: 'Palette',
    sortOrder: 7,
    isActive: true
  },
  {
    name: 'Other',
    description: 'Other technology courses and miscellaneous topics',
    color: '#6B7280',
    icon: 'BookOpen',
    sortOrder: 8,
    isActive: true
  }
];

const seedCategories = async () => {
  try {
    console.log('🌱 Starting category seeding...');
    
    // Clear existing categories
    await Category.deleteMany({});
    console.log('🗑️ Cleared existing categories');
    
    // Insert default categories
    const categories = await Category.insertMany(defaultCategories);
    console.log(`✅ Successfully seeded ${categories.length} categories`);
    
    // Log the created categories
    categories.forEach(category => {
      console.log(`   - ${category.name} (${category.color})`);
    });
    
    return categories;
  } catch (error) {
    console.error('❌ Error seeding categories:', error);
    throw error;
  }
};

// Run seeder if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  // Connect to database
  import('../config/database.js').then(({ default: connectDB }) => {
    connectDB()
      .then(() => {
        console.log('📡 Connected to database');
        return seedCategories();
      })
      .then(() => {
        console.log('🎉 Category seeding completed successfully');
        process.exit(0);
      })
      .catch((error) => {
        console.error('💥 Category seeding failed:', error);
        process.exit(1);
      });
  });
}

export default seedCategories;
