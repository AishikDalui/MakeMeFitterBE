const db = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const SALT_ROUNDS = 12;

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
   * Cleanup expired tokens (maintenance)
   */
  static async cleanupExpired() {
    await db.query(
      `DELETE FROM refresh_tokens WHERE expires_at < NOW() OR revoked = TRUE`
    );
  }
}

module.exports = { UserModel, RefreshTokenModel };
