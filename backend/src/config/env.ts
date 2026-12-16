import 'dotenv/config';
import { z } from 'zod';

const boolish = z
  .string()
  .optional()
  .transform((v) => (v ?? '').trim().toLowerCase())
  .pipe(z.enum(['', 'true', 'false', '1', '0', 'yes', 'no']))
  .transform((v) => v === 'true' || v === '1' || v === 'yes');

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const intWithDefault = (def: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== '' ? Number(v) : def))
    .pipe(z.number().int().min(min).max(max));

const EnvSchema = z.object({
  NODE_ENV: z.string().optional().default('development'),
  PORT: intWithDefault(3000, 1, 65535),
  HOST: z.string().optional().default('0.0.0.0'),

  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: optionalString,
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: optionalString,
  DEEPSEEK_API_KEY: optionalString,
  DEEPSEEK_MODEL: optionalString,
  DEEPSEEK_BASE_URL: z.string().optional().default('https://api.deepseek.com'),

  OCR_PROVIDER: z
    .string()
    .optional()
    .transform((v) => (v ?? '').trim().toLowerCase() || 'mock')
    .pipe(z.enum(['mock', 'google-vision'])),
  GOOGLE_APPLICATION_CREDENTIALS: optionalString,

  AI_REQUEST_TIMEOUT_MS: intWithDefault(30000, 1000, 180000),
  MOCK_AI_ENABLED: boolish,

  CORS_ORIGINS: z.string().optional().default('*'),
  RATE_LIMIT_WINDOW_MS: intWithDefault(60000, 1000, 3600000),
  RATE_LIMIT_MAX: intWithDefault(60, 1, 100000),
  MAX_UPLOAD_MB: intWithDefault(8, 1, 50),
  API_ACCESS_TOKEN: optionalString,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional().default('info'),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
