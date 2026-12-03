import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().min(1).default('postgresql://balcao:balcao@localhost:5432/balcao'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().default('balcao-dev-secret'),
  UPLOAD_DIR: z.string().default('/tmp/balcao/uploads'),
  AI_MODE: z.enum(['fake', 'openai']).default('fake'),
  OPENAI_API_KEY: z.string().optional(),
  TRIAGE_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
})

export const env = schema.parse(process.env)
