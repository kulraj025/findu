// Central settings and shared constants (business rules live here, not in code paths).
const crypto = require('crypto');
require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}
if (isProd && process.env.MOCK_SSO === 'true') {
  throw new Error('MOCK_SSO must be false in production');
}
if (isProd && process.env.GOOGLE_ALLOW_ANY_DOMAIN === 'true') {
  throw new Error('GOOGLE_ALLOW_ANY_DOMAIN must be false in production');
}
if (isProd && process.env.EMAIL_DEV_MODE === 'true') {
  throw new Error('EMAIL_DEV_MODE must be false in production');
}

const clientId = process.env.GOOGLE_CLIENT_ID || '';
const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const emailConfigured = Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

module.exports = {
  isProd,
  port,
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  // Mock sign-in is a course-demo convenience, never a production identity provider.
  mockSso: process.env.MOCK_SSO === 'true' || (process.env.NODE_ENV !== 'production' && process.env.MOCK_SSO !== 'false'),
  holdingDays: Number(process.env.HOLDING_DAYS) || 30, // BR-1 [CONFIRM with office]
  emailDomain: '@deu.ac.kr',
  google: {
    clientId,
    clientSecret,
    redirectUri: process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/api/auth/google/callback`,
    allowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN || '@deu.ac.kr',
    allowAnyDomain: process.env.GOOGLE_ALLOW_ANY_DOMAIN === 'true',
    enabled: Boolean(clientId && clientSecret)
  },
  email: {
    configured: emailConfigured,
    devMode: process.env.EMAIL_DEV_MODE === 'true' && !isProd && !emailConfigured,
    apiKey: process.env.BREVO_API_KEY || '',
    from: process.env.EMAIL_FROM || '',
    fromName: process.env.EMAIL_FROM_NAME || 'FindU'
  },
  categories: ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'],
  roles: ['student', 'staff', 'admin'],
  maxPhotoBytes: 2 * 1024 * 1024
};
