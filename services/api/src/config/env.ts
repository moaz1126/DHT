import path from 'node:path';
import { randomBytes } from 'node:crypto';

const DEFAULT_DEV_CORS_ORIGINS = [
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:3002',
  'http://127.0.0.1:3002',
];

const DEV_FALLBACK_AUTH_SECRET = 'dht-dev-local-auth-secret-change-in-production';

function resolveAuthSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === 'production') {
    console.warn('[DHT API] AUTH_SECRET is not set in production; generating ephemeral per-process secret.');
    return randomBytes(32).toString('hex');
  }

  return DEV_FALLBACK_AUTH_SECRET;
}

function parseCorsOrigins(raw?: string): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_DEV_CORS_ORIGINS;
  if (trimmed === '*') return ['*'];
  const parsed = trimmed
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_DEV_CORS_ORIGINS;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 3000),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiInternalKey: process.env.AI_INTERNAL_KEY || '',
  authSecret: resolveAuthSecret(),
  enableDemoAuth:
    nodeEnv === 'production'
      ? process.env.ENABLE_DEMO_AUTH === 'true'
      : process.env.ENABLE_DEMO_AUTH !== 'false',
  corsOrigins,
  dbPath: process.env.DHT_DB_PATH?.trim() || path.resolve(__dirname, '../../data/dht.db'),
  publicApiBaseUrl: process.env.PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') || '',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceKey:
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioWhatsappFrom: process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
  whatsappCloudToken: process.env.WHATSAPP_CLOUD_TOKEN || '',
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  whatsappTemplateName: process.env.WHATSAPP_TEMPLATE_NAME || '',
  whatsappTemplateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US',
  whatsappTemplateIncludeAlert: process.env.WHATSAPP_TEMPLATE_INCLUDE_ALERT === 'true',
  gmailClientId: process.env.GMAIL_CLIENT_ID || '',
  gmailClientSecret: process.env.GMAIL_CLIENT_SECRET || '',
  gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN || '',
  gmailFromEmail: process.env.GMAIL_FROM_EMAIL || '',
  pushNotificationsEnabled: process.env.PUSH_NOTIFICATIONS_ENABLED === 'true',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || '',
};

export function isCorsOriginAllowed(origin?: string): boolean {
  if (!origin) return true;
  if (env.corsOrigins.includes('*')) return true;
  return env.corsOrigins.includes(origin);
}
