# Payment Seeder

This seeder creates dummy payment data for testing the Excel export functionality in the Payment Management system.

## What it creates:

- **10 Students**: Various dummy student accounts with realistic names and emails
- **6 Courses**: Different courses across various categories (Web Development, Programming, Marketing, etc.)
- **50 Payments**: Random payment records with different statuses and amounts

## Payment Data Includes:

- Student information (name, email)
- Course details (title, instructor, price)
- Payment amounts and currencies (USD, EUR, GBP)
- Payment statuses (succeeded, failed, pending, canceled)
- Stripe Payment Intent IDs and Session IDs
- Realistic timestamps (spread over last 6 months)
- Payment metadata and receipt URLs

## How to run:

### Option 1: Using npm script (recommended)
```bash
cd backend
npm run seed-payments
```

### Option 2: Direct execution
```bash
cd backend
node seeders/paymentSeeder.js
```

## Data Distribution:

- **75%** of payments are successful
- **10%** are failed
- **10%** are pending
- **5%** are canceled

## Generated Statistics:

The seeder will show you:
- Total number of payments created
- Breakdown by payment status
- Total revenue from successful payments
- Average payment amount

## Notes:

- The seeder will clear existing payment data before creating new ones
- Students and courses are created if they don't exist
- All data is marked as test data in metadata
- Payment dates are randomly distributed over the last 6 months

## Testing the Export:

After running the seeder, you can:
1. Start your frontend application
2. Navigate to Admin → Payment Management
3. Click the "Export" button to test the Excel export functionality
4. The exported file will contain all the dummy payment data
