const dotenv = require('dotenv');
dotenv.config();

// ============================================
// C2 FIX: Fail-fast if JWT secrets are weak/unset
// ============================================
const WEAK_SECRET_PATTERNS = ['dev-secret', 'change', 'your-', 'placeholder', 'secret', 'password', 'test'];

function validateSecret(name, value) {
  if (!value) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`FATAL: ${name} is not set. Cannot start in production without secure secrets.`);
    }
    console.warn(`[SECURITY WARNING] ${name} is not set. Using fallback for development ONLY.`);
    return false;
  }
  if (value.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`FATAL: ${name} is too short (${value.length} chars). Use at least 32 characters.`);
    }
    console.warn(`[SECURITY WARNING] ${name} is only ${value.length} chars. Use 32+ chars in production.`);
  }
  const lowerVal = value.toLowerCase();
  for (const pattern of WEAK_SECRET_PATTERNS) {
    if (lowerVal.includes(pattern)) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(`FATAL: ${name} contains weak pattern '${pattern}'. Use a cryptographically random secret.`);
      }
      console.warn(`[SECURITY WARNING] ${name} contains weak pattern '${pattern}'. Change before production.`);
      break;
    }
  }
  return true;
}

// Validate JWT secrets on startup
validateSecret('JWT_SECRET', process.env.JWT_SECRET);
validateSecret('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET);

module.exports = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/makemefitter',
    // L2 FIX: Explicit connection pool configuration
    poolMax: parseInt(process.env.DB_POOL_MAX, 10) || 20,
    poolIdleTimeout: parseInt(process.env.DB_POOL_IDLE_TIMEOUT, 10) || 30000,
    poolConnectionTimeout: parseInt(process.env.DB_POOL_CONNECTION_TIMEOUT, 10) || 5000,
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret-not-for-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-not-for-production',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000, // 15 min
    max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    // L3 FIX: Redis authentication support
    password: process.env.REDIS_PASSWORD || null,
  },
  ai: {
    apiKey: process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || null,
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  },
  // OAuth configuration for C1 fix
  oauth: {
    googleClientId: process.env.GOOGLE_CLIENT_ID || 'your-google-client-id',
    appleBundleId: process.env.APPLE_BUNDLE_ID || 'your-apple-bundle-id',
  },
  // CORS whitelist for H2 fix
  corsOrigins: process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim())
    : ['http://localhost:3001', 'http://localhost:5173'],
};
