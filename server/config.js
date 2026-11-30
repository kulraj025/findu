// Central deployment settings. Production values come only from Vercel environment
// variables; no credential or data location is inferred from source files.
const crypto = require('crypto');
require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';
const onVercel = Boolean(process.env.VERCEL);
const port = Number(process.env.PORT) || 3000;
const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`;
const emailProvider = (process.env.EMAIL_PROVIDER || 'brevo').toLowerCase();
const emailApiKeyName = emailProvider === 'resend' ? 'RESEND_API_KEY' : 'BREVO_API_KEY';
const emailApiKey = process.env[emailApiKeyName] || '';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

if (isProd || onVercel) {
  assert(Boolean(process.env.JWT_SECRET), 'JWT_SECRET must be set in production');
  assert(process.env.JWT_SECRET.length >= 32, 'JWT_SECRET must be at least 32 characters');
  assert(Boolean(process.env.DATABASE_URL), 'DATABASE_URL must be set in production');
  assert(Boolean(process.env.BLOB_READ_WRITE_TOKEN), 'BLOB_READ_WRITE_TOKEN must be set in production');
  assert(Boolean(process.env.CRON_SECRET), 'CRON_SECRET must be set in production');
  assert(process.env.MOCK_SSO !== 'true', 'MOCK_SSO must never be enabled on a deployed instance');
  assert(process.env.GOOGLE_ALLOW_ANY_DOMAIN !== 'true', 'GOOGLE_ALLOW_ANY_DOMAIN must be false in production');
  assert(process.env.EMAIL_DEV_MODE !== 'true', 'EMAIL_DEV_MODE must be false in production');
  assert(Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in production');
  assert(['brevo', 'resend'].includes(emailProvider),
    'EMAIL_PROVIDER must be brevo or resend');
  // Email can be deferred for a public read/report preview. If only one half
  // of the provider config is present, treat email as unconfigured, warn, and
  // disable email-only features. Do not crash unrelated APIs. Guest claims stay refused while absent.

}

if (isProd) {
  let parsed;
  try { parsed = new URL(publicUrl); } catch { throw new Error('PUBLIC_URL must be an absolute HTTPS URL'); }
  assert(parsed.protocol === 'https:', 'PUBLIC_URL must use HTTPS in production');
  const redirect = process.env.GOOGLE_REDIRECT_URI || `${publicUrl}/api/auth/google/callback`;
  let redirectUrl;
  try { redirectUrl = new URL(redirect); } catch { throw new Error('GOOGLE_REDIRECT_URI must be absolute'); }
  assert(redirectUrl.protocol === 'https:', 'GOOGLE_REDIRECT_URI must use HTTPS in production');
  assert(redirectUrl.hostname.toLowerCase() === parsed.hostname.toLowerCase(),
    'GOOGLE_REDIRECT_URI host must match PUBLIC_URL');
}

const clientId = process.env.GOOGLE_CLIENT_ID || '';
const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const emailFrom = process.env.EMAIL_FROM || '';
const emailPartial = Boolean((emailApiKey && !emailFrom) || (!emailApiKey && emailFrom));
const emailConfigured = Boolean(emailApiKey && emailFrom);
const emailWarning = emailPartial
  ? 'Email is partially configured. Set both the email API key and EMAIL_FROM, or remove both. Email features are disabled until configuration is complete.'
  : null;
const googleAllowedDomains = (process.env.GOOGLE_ALLOWED_DOMAINS || (isProd || onVercel ? '' : 'campus.edu,deu.ac.kr'))
  .split(',')
  .map((d) => d.trim().replace(/^@/, '').toLowerCase())
  .filter(Boolean);

if ((isProd || onVercel) && !googleAllowedDomains.length) {
  throw new Error('GOOGLE_ALLOWED_DOMAINS must contain at least one owner-approved campus domain');
}

// Demo sign-in is a local development convenience. A deployed instance can never
// enable it, even if a stale environment variable says otherwise.
const mockSso = !isProd && !onVercel && process.env.MOCK_SSO !== 'false';
const storageDriver = process.env.STORAGE_DRIVER || (isProd || onVercel ? 'blob' : 'memory');

if ((isProd || onVercel) && storageDriver !== 'blob') {
  throw new Error('Deployed instances must use STORAGE_DRIVER=blob');
}

module.exports = {
  isProd,
  onVercel,
  deployEnv: process.env.VERCEL_ENV || (isProd ? 'production' : 'development'),
  port,
  publicUrl,
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  cookieDomain: process.env.SESSION_COOKIE_DOMAIN || undefined,
  mockSso,
  holdingDays: Number(process.env.HOLDING_DAYS) || 30, // [CONFIRM with the desk]
  retentionEnabled: process.env.RETENTION_ENABLED === 'true' &&
    (!isProd || process.env.RETENTION_POLICY_CONFIRMED === 'true'),
  allowedEmailDomains: ['campus.edu', 'deu.ac.kr'],
  google: {
    clientId,
    clientSecret,
    redirectUri: process.env.GOOGLE_REDIRECT_URI || `${publicUrl}/api/auth/google/callback`,
    allowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN || '@campus.edu',
    allowedDomains: googleAllowedDomains,
    allowAnyDomain: !isProd && !onVercel && process.env.GOOGLE_ALLOW_ANY_DOMAIN === 'true',
    enabled: Boolean(clientId && clientSecret)
  },
  email: {
    configured: emailConfigured,
    provider: emailProvider,
    devMode: process.env.EMAIL_DEV_MODE === 'true' && !isProd && !onVercel && !emailConfigured,
    apiKey: emailApiKey,
    from: emailFrom,
    fromName: process.env.EMAIL_FROM_NAME || 'FindU',
    warning: emailWarning
  },
  storage: {
    driver: storageDriver,
    token: process.env.BLOB_READ_WRITE_TOKEN || '',
    bucket: process.env.BLOB_BUCKET_NAME || 'findu-uploads'
  },
  cronSecret: process.env.CRON_SECRET || '',
  migrationEnabled: process.env.MIGRATION_ENDPOINT_ENABLED === 'true',
  categories: ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'],
  roles: ['student', 'staff', 'admin'],
  maxPhotoBytes: 2 * 1024 * 1024
};
