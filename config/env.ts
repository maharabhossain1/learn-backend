import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  SQL_PRACTICE_HUB_API_URL: z.string().url().default('http://localhost:8000/api'),
  AUTH_SECRET: z.string().min(1),
});

export const env = envSchema.parse(process.env);
