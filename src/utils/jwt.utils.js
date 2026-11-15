const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');

/**
 * Generate an access token (short-lived, 15 min)
 */
function generateAccessToken(user) {
  const payload = {
    sub: user.id,
    email: user.email,
    type: 'access',
  };
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}

/**
 * Generate a refresh token (long-lived, 7 days)
 * This is an opaque token — not a JWT — stored hashed in the DB
 */
function generateRefreshToken() {
  return crypto.randomBytes(40).toString('hex');
}

/**
 * Verify an access token
 */
function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

/**
 * Calculate refresh token expiry date
 */
function getRefreshTokenExpiry() {
  const match = config.jwt.refreshExpiresIn.match(/^(\d+)([dhms])$/);
  if (!match) throw new Error('Invalid refresh token expiry format');

  const value = parseInt(match[1], 10);
  const unit = match[2];
  const ms = {
    d: value * 24 * 60 * 60 * 1000,
    h: value * 60 * 60 * 1000,
    m: value * 60 * 1000,
    s: value * 1000,
  }[unit];

  return new Date(Date.now() + ms);
}

/**
 * Format user object for API response (strip sensitive fields)
 */
function sanitizeUser(user) {
  const { password_hash, ...safe } = user;
  return {
    id: safe.id,
    email: safe.email,
    firstName: safe.first_name,
    lastName: safe.last_name,
    experienceLevel: safe.experience_level,
    unitPref: safe.unit_pref,
    primaryGoal: safe.primary_goal,
    trainingAgeMonths: safe.training_age_months,
    createdAt: safe.created_at,
    updatedAt: safe.updated_at,
  };
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  getRefreshTokenExpiry,
  sanitizeUser,
};
