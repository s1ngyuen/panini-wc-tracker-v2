import type { Config } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

export default {
  schema:  './src/db/schema.ts',
  out:     './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Direct (unpooled) connection -- migrations only, never DATABASE_URL
    // (the pooled string the app uses at runtime).
    url: process.env.DIRECT_URL!,
  },
} satisfies Config;
