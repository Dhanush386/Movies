import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server/.env first, then fallback to repo root .env without overriding existing env vars
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function stripTrailingSlashes(value) {
  let result = value.trim();
  while (result.endsWith('/')) {
    result = result.slice(0, -1);
  }
  return result;
}

function parseOrigins(raw) {
  if (!raw || raw.trim() === '*') {
    return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  }
  return raw
    .split(',')
    .map(stripTrailingSlashes)
    .filter(Boolean);
}

export function getConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number.parseInt(process.env.PORT || '3001', 10);
  const clientOrigins = parseOrigins(process.env.CLIENT_URL);

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    clientOrigins,
    allowAllLocalOrigins: !process.env.CLIENT_URL && nodeEnv !== 'production',
    stunUrl: process.env.STUN_URL || 'stun:stun.l.google.com:19302',
    stunUrlSecondary: process.env.STUN_URL_SECONDARY || 'stun:stun1.l.google.com:19302',
    turnUrl: process.env.TURN_URL || '',
    turnUsername: process.env.TURN_USERNAME || '',
    turnCredential: process.env.TURN_CREDENTIAL || '',
    turnStaticAuthSecret: process.env.TURN_STATIC_AUTH_SECRET || '',
    turnCredentialTtlSeconds: Number.parseInt(process.env.TURN_CREDENTIAL_TTL_SECONDS || '43200', 10),
    cloudflareTurnKeyId: process.env.CLOUDFLARE_TURN_KEY_ID || '',
    cloudflareTurnApiToken: process.env.CLOUDFLARE_TURN_API_TOKEN || '',
    stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    unlimitedEmails: (process.env.UNLIMITED_ADMIN_EMAILS || 'dhanush74244@gmail.com')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  };
}
