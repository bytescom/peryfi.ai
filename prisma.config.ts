import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

// Load .env.local first (Supabase pooler/direct DB URLs), then .env as fallback
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Use session-mode DIRECT_URL for Supabase CLI operations (db pull, db push, migrate)
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
