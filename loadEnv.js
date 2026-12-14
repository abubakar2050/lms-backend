import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// On Vercel or production, platform environment variables must never be overwritten by a bundled .env file
const isDeployed = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

dotenv.config({ 
  path: path.join(__dirname, '.env'),
  override: !isDeployed 
});

