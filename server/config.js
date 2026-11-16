// Central settings and shared constants (business rules live here, not in code paths).
const crypto = require('crypto');

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = {
  isProd,
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  mockSso: process.env.MOCK_SSO !== 'false',
  holdingDays: Number(process.env.HOLDING_DAYS) || 30, // BR-1 [CONFIRM with office]
  emailDomain: '@deu.ac.kr',
  categories: ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'],
  roles: ['student', 'staff', 'admin'],
  maxPhotoBytes: 2 * 1024 * 1024
};
