const db = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const SALT_ROUNDS = 12;

// M1 FIX: In-memory login attempt tracker (use Redis in clustered production)
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

class UserModel {
  /**
   * Create a new user
   */
  static async create({ email, password, firstName, lastName }) {
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const result = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, created_at`,
      [email.toLowerCase(), passwordHash, firstName || null, lastName || null]
    );
    return result.rows[0];
  }

  /**
   * Find user by email
   */
  static async findByEmail(email) {
    const result = await db.query(
      `SELECT id, email, password_hash, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, created_at, updated_at
       FROM users WHERE email = $1`,
      [email.toLowerCase()]
    );
    return result.rows[0] || null;
  }

  /**
   * Find user by ID (without password)
   */
  static async findById(id) {
    const result = await db.query(
      `SELECT id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, created_at, updated_at
       FROM users WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  /**
   * Update user profile fields
   */
  static async updateProfile(id, fields) {
    const fieldMap = {
      firstName: 'first_name',
      lastName: 'last_name',
      experienceLevel: 'experience_level',
      unitPref: 'unit_pref',
      primaryGoal: 'primary_goal',
      trainingAgeMonths: 'training_age_months',
      first_name: 'first_name',
      last_name: 'last_name',
      experience_level: 'experience_level',
      unit_pref: 'unit_pref',
      primary_goal: 'primary_goal',
      training_age_months: 'training_age_months',
    };

    const setClauses = [];
    const values = [];
    let idx = 1;

    for (const [key, value] of Object.entries(fields)) {
      if (fieldMap[key] !== undefined && value !== undefined) {
        setClauses.push(`${fieldMap[key]} = $${idx}`);
        values.push(value);
        idx++;
      }
    }

    if (setClauses.length === 0) {
      return this.findById(id);
    }

    setClauses.push(`updated_at = NOW()`);
    values.push(id);

    const query = `
      UPDATE users
      SET ${setClauses.join(', ')}
      WHERE id = $${idx}
      RETURNING id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, created_at, updated_at
    `;

    const result = await db.query(query, values);
    return result.rows[0] || null;
  }

  /**
   * Find or create user via OAuth (Google or Apple)
   */
  static async findOrCreateByOAuth({ provider, providerId, email, firstName, lastName }) {
    // 1. Check if user already exists with this provider and providerId
    let res = await db.query(
      `SELECT id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, auth_provider, auth_provider_id, created_at
       FROM users WHERE auth_provider = $1 AND auth_provider_id = $2`,
      [provider, providerId]
    );

    if (res.rows[0]) {
      return res.rows[0];
    }

    // 2. Check if user exists by email (link OAuth account)
    res = await db.query(
      `SELECT id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, auth_provider, auth_provider_id, created_at
       FROM users WHERE email = $1`,
      [email.toLowerCase()]
    );

    if (res.rows[0]) {
      const existing = res.rows[0];
      const updateRes = await db.query(
        `UPDATE users 
         SET auth_provider = $1, auth_provider_id = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, auth_provider, auth_provider_id, created_at`,
        [provider, providerId, existing.id]
      );
      return updateRes.rows[0];
    }

    // 3. Create new user via OAuth
    const insertRes = await db.query(
      `INSERT INTO users (email, auth_provider, auth_provider_id, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, first_name, last_name, experience_level, unit_pref, primary_goal, training_age_months, auth_provider, auth_provider_id, created_at`,
      [email.toLowerCase(), provider, providerId, firstName || null, lastName || null]
    );

    return insertRes.rows[0];
  }

  /**
   * Update user password
   */
  static async updatePassword(userId, newPassword) {
    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await db.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [passwordHash, userId]
    );
  }

  /**
   * Delete user account completely (GDPR cascade)
   */
  static async deleteAccount(userId) {
    await db.query(`DELETE FROM users WHERE id = $1`, [userId]);
  }

  /**
   * Verify a password against stored hash
   */
  static async verifyPassword(plainPassword, passwordHash) {
    return bcrypt.compare(plainPassword, passwordHash);
  }

  // ============================================
  // M1 FIX: Login attempt tracking & lockout
  // ============================================

  /**
   * Check if an email is currently locked out from login attempts
   */
  static async checkLoginLockout(email) {
    const key = email.toLowerCase();
    const record = loginAttempts.get(key);

    if (!record) {
      return { isLocked: false };
    }

    // Check if lockout has expired
    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const remainingMs = record.lockedUntil - Date.now();
      return {
        isLocked: true,
        remainingMinutes: Math.ceil(remainingMs / 60000),
      };
    }

    // Lockout expired — clear record
    if (record.lockedUntil && Date.now() >= record.lockedUntil) {
      loginAttempts.delete(key);
    }

    return { isLocked: false };
  }

  /**
   * Record a failed login attempt
   */
  static async recordFailedLogin(email) {
    const key = email.toLowerCase();
    const record = loginAttempts.get(key) || { attempts: 0, lockedUntil: null };

    record.attempts += 1;
    record.lastAttempt = Date.now();

    // Lock after MAX_LOGIN_ATTEMPTS consecutive failures
    if (record.attempts >= MAX_LOGIN_ATTEMPTS) {
      record.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      console.warn(`[SECURITY] Account locked for ${email} after ${record.attempts} failed attempts.`);
    }

    loginAttempts.set(key, record);
  }

  /**
   * Clear failed login attempts on successful login
   */
  static async clearFailedLogins(email) {
    loginAttempts.delete(email.toLowerCase());
  }
}

class RefreshTokenModel {
  /**
   * Hash a refresh token for secure storage
   */
  static hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Store a refresh token
   */
  static async create(userId, token, expiresAt) {
    const tokenHash = this.hashToken(token);
    const result = await db.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [userId, tokenHash, expiresAt]
    );
    return result.rows[0];
  }

  /**
   * Find a valid (non-revoked, non-expired) refresh token
   */
  static async findValid(token) {
    const tokenHash = this.hashToken(token);
    const result = await db.query(
      `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked
       FROM refresh_tokens rt
       WHERE rt.token_hash = $1
         AND rt.revoked = FALSE
         AND rt.expires_at > NOW()`,
      [tokenHash]
    );
    return result.rows[0] || null;
  }

  /**
   * M3 FIX: Detect refresh token reuse (token that was already rotated/revoked)
   * If a revoked token is presented, it means the token was stolen and used by both
   * the legitimate user and the attacker.
   */
  static async detectReuse(token) {
    const tokenHash = this.hashToken(token);
    const result = await db.query(
      `SELECT rt.id, rt.user_id, rt.revoked, rt.replaced_by
       FROM refresh_tokens rt
       WHERE rt.token_hash = $1
         AND rt.revoked = TRUE`,
      [tokenHash]
    );
    return result.rows[0] || null;
  }

  /**
   * Revoke a specific refresh token (for rotation)
   */
  static async revoke(tokenId, replacedById) {
    await db.query(
      `UPDATE refresh_tokens SET revoked = TRUE, replaced_by = $2 WHERE id = $1`,
      [tokenId, replacedById || null]
    );
  }

  /**
   * Revoke all refresh tokens for a user (logout all devices)
   */
  static async revokeAllForUser(userId) {
    await db.query(
      `UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1 AND revoked = FALSE`,
      [userId]
    );
  }

  /**
   * M2 FIX: Cleanup expired and revoked tokens (called by scheduled job)
   */
  static async cleanupExpired() {
    const result = await db.query(
      `DELETE FROM refresh_tokens WHERE expires_at < NOW() OR (revoked = TRUE AND created_at < NOW() - INTERVAL '7 days')`
    );
    return result.rowCount;
  }
}

module.exports = { UserModel, RefreshTokenModel };
