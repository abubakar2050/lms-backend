import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from '../models/User.js';
import connectDB from '../config/database.js';

// Configure dotenv
dotenv.config();

const adminUsers = [
  {
    name: 'System Administrator',
    email: 'admin@studentlms.com',
    password: 'admin123456',
    role: 'admin'
  },
  {
    name: 'Super Admin',
    email: 'superadmin@studentlms.com',
    password: 'superadmin123',
    role: 'admin'
  }
];

const seedAdmins = async () => {
  try {
    // Connect to database
    await connectDB();
    
    console.log('🔄 Seeding admin users...');
    
    let createdCount = 0;
    let existingCount = 0;
    
    for (const adminData of adminUsers) {
      // Check if admin already exists
      const existingAdmin = await User.findOne({ email: adminData.email });
      
      if (existingAdmin) {
        console.log(`⚠️  Admin user ${adminData.email} already exists!`);
        existingCount++;
        continue;
      }
      
      // Create admin user
      const adminUser = new User({
        name: adminData.name,
        email: adminData.email,
        password: adminData.password, // This will be hashed automatically
        role: adminData.role,
        isActive: true
      });
      
      await adminUser.save();
      
      console.log(`✅ Admin user created: ${adminData.email}`);
      createdCount++;
    }
    
    console.log('\n📊 Summary:');
    console.log(`✅ Created: ${createdCount} admin users`);
    console.log(`⚠️  Existing: ${existingCount} admin users`);
    
    if (createdCount > 0) {
      console.log('\n🔐 Default Admin Credentials:');
      console.log('📧 Email: admin@studentlms.com');
      console.log('🔐 Password: admin123456');
      console.log('');
      console.log('📧 Email: superadmin@studentlms.com');
      console.log('🔐 Password: superadmin123');
      console.log('');
      console.log('⚠️  IMPORTANT: Please change default passwords after first login!');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding admin users:', error.message);
    process.exit(1);
  }
};

// Run the seeder
seedAdmins();
