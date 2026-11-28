import 'dotenv/config';
import { z } from 'zod';

const boolString = z
  .union([z.boolean(), z.string()])
  .transform((v) => {
    if (typeof v === 'boolean') return v;
    return ['true', '1', 'yes', 'on'].includes(v.trim().toLowerCase());
  });

const optionalUrl = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim().replace(/\/+$/, '') : undefined))
  .pipe(z.string().url().optional());

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

export const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(20, 'DISCORD_TOKEN is required'),
  DISCORD_CLIENT_ID: z.string().min(10, 'DISCORD_CLIENT_ID is required'),
  DISCORD_DEV_GUILD_ID: optionalNonEmpty,

  ENCRYPTION_KEY: z
    .string()
    .min(32, 'ENCRYPTION_KEY must be at least 32 characters (64 hex chars recommended)'),

  PUBLIC_BASE_URL: z
    .string()
    .url('PUBLIC_BASE_URL must be a valid URL (e.g. https://bot.example.com)')
    .transform((v) => v.replace(/\/+$/, '')),
  HTTP_HOST: z.string().default('0.0.0.0'),
  HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DEFAULT_PANEL_URL: optionalUrl,
  DEFAULT_OAUTH_PROVIDER_UUID: optionalNonEmpty,
  ALLOW_CUSTOM_PANEL_URL: boolString.default(true),

  DATABASE_URL: z.string().min(1).default('sqlite:./data/calagobot.db'),

  DISCORD_OAUTH_CLIENT_ID: optionalNonEmpty,
  DISCORD_OAUTH_CLIENT_SECRET: optionalNonEmpty,

  ENABLE_THREAD_CONSOLE: boolString.default(false),
  MAX_CONSOLES_PER_USER: z.coerce.number().int().min(1).max(20).default(3),
  CONSOLE_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  CONSOLE_MAX_DURATION_SECONDS: z.coerce.number().int().min(120).max(86400).default(3600),
  PANEL_REFRESH_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(30),

  DEFAULT_LOCALE: z.string().default('en'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid Calagobot environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
