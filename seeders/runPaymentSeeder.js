#!/usr/bin/env node

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const runPaymentSeeder = async () => {
  try {
    console.log('🚀 Starting Payment Seeder...\n');
    
    // Run the payment seeder
    const { stdout, stderr } = await execAsync('node backend/seeders/paymentSeeder.js');
    
    if (stdout) {
      console.log(stdout);
    }
    
    if (stderr) {
      console.error(stderr);
    }
    
    console.log('\n🎉 Payment seeder completed!');
  } catch (error) {
    console.error('❌ Error running payment seeder:', error.message);
    process.exit(1);
  }
};

runPaymentSeeder();
