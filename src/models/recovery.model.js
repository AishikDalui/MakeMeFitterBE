const db = require('../config/database');

class RecoveryModel {
  /**
   * Log or update daily recovery record (Upsert)
   */
  static async upsert(userId, { logDate, sleepHours, sorenessScore, energyLevel, bodyWeightKg }) {
    const targetDate = logDate || new Date().toISOString().split('T')[0];

    const query = `
      INSERT INTO recovery_logs (user_id, log_date, sleep_hours, soreness_score, energy_level, body_weight_kg)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (user_id, log_date)
      DO UPDATE SET
        sleep_hours = COALESCE(EXCLUDED.sleep_hours, recovery_logs.sleep_hours),
        soreness_score = COALESCE(EXCLUDED.soreness_score, recovery_logs.soreness_score),
        energy_level = COALESCE(EXCLUDED.energy_level, recovery_logs.energy_level),
        body_weight_kg = COALESCE(EXCLUDED.body_weight_kg, recovery_logs.body_weight_kg),
        created_at = NOW()
      RETURNING id, user_id, log_date::text as log_date, sleep_hours, soreness_score, energy_level, body_weight_kg, created_at
    `;

    const res = await db.query(query, [
      userId,
      targetDate,
      sleepHours !== undefined ? parseFloat(sleepHours) : null,
      sorenessScore !== undefined ? parseInt(sorenessScore, 10) : null,
      energyLevel !== undefined ? parseInt(energyLevel, 10) : null,
      bodyWeightKg !== undefined ? parseFloat(bodyWeightKg) : null,
    ]);

    const log = res.rows[0];
    const readiness = this.calculateReadiness(log);

    return {
      ...log,
      readiness,
    };
  }

  /**
   * List recovery logs for a user with optional date filtering
   */
  static async findByUserId(userId, { startDate, endDate, limit = 30 } = {}) {
    let query = `
      SELECT id, user_id, log_date::text as log_date, sleep_hours, soreness_score, energy_level, body_weight_kg, created_at
      FROM recovery_logs
      WHERE user_id = $1
    `;
    const params = [userId];

    if (startDate) {
      params.push(startDate);
      query += ` AND log_date >= $${params.length}`;
    }
    if (endDate) {
      params.push(endDate);
      query += ` AND log_date <= $${params.length}`;
    }

    query += ` ORDER BY log_date DESC LIMIT $${params.length + 1}`;
    params.push(Math.min(parseInt(limit, 10) || 30, 100));

    const res = await db.query(query, params);
    return res.rows.map((row) => ({
      ...row,
      readiness: this.calculateReadiness(row),
    }));
  }

  /**
   * Find recovery log for a specific date
   */
  static async findByDate(userId, date) {
    const res = await db.query(
      `SELECT id, user_id, log_date::text as log_date, sleep_hours, soreness_score, energy_level, body_weight_kg, created_at
       FROM recovery_logs
       WHERE user_id = $1 AND log_date = $2`,
      [userId, date]
    );
    if (!res.rows[0]) return null;
    return {
      ...res.rows[0],
      readiness: this.calculateReadiness(res.rows[0]),
    };
  }

  /**
   * Find the most recent recovery log
   */
  static async getLatest(userId) {
    const res = await db.query(
      `SELECT id, user_id, log_date::text as log_date, sleep_hours, soreness_score, energy_level, body_weight_kg, created_at
       FROM recovery_logs
       WHERE user_id = $1
       ORDER BY log_date DESC
       LIMIT 1`,
      [userId]
    );
    if (!res.rows[0]) return null;
    return {
      ...res.rows[0],
      readiness: this.calculateReadiness(res.rows[0]),
    };
  }

  /**
   * Deterministic 0-100 Daily Readiness Score calculation
   */
  static calculateReadiness(log) {
    if (!log) return null;

    const sleep = parseFloat(log.sleep_hours) || 0;
    const energy = parseInt(log.energy_level, 10) || 3;
    const soreness = parseInt(log.soreness_score, 10) || 3;

    // 1. Sleep points (0-40)
    let sleepPoints = 0;
    if (sleep >= 8) sleepPoints = 40;
    else if (sleep >= 7) sleepPoints = 35;
    else if (sleep >= 6) sleepPoints = 25;
    else if (sleep >= 5) sleepPoints = 15;
    else sleepPoints = Math.max(0, Math.round(sleep * 2));

    // 2. Energy points (0-30)
    const energyMap = { 5: 30, 4: 24, 3: 18, 2: 10, 1: 5 };
    const energyPoints = energyMap[energy] || 18;

    // 3. Soreness points (0-30, lower soreness gives higher points)
    const sorenessMap = { 1: 30, 2: 25, 3: 18, 4: 10, 5: 3 };
    const sorenessPoints = sorenessMap[soreness] || 18;

    const score = Math.min(100, Math.max(0, sleepPoints + energyPoints + sorenessPoints));

    let tier = 'Moderate';
    let recommendation = 'Standard training stimulus recommended.';

    if (score >= 85) {
      tier = 'Optimal';
      recommendation = 'Prime recovery state. Green light for progressive overload and heavy compounds.';
    } else if (score >= 70) {
      tier = 'Good';
      recommendation = 'Solid readiness profile. Execute planned sets and maintain target intensities.';
    } else if (score >= 50) {
      tier = 'Moderate';
      recommendation = 'Moderate fatigue. Keep working sets at RPE <= 8 and prioritize rest intervals.';
    } else {
      tier = 'Fatigued';
      recommendation = 'High systemic strain detected. Consider reducing volume by 20% or taking an active recovery day.';
    }

    return {
      score,
      tier,
      recommendation,
      breakdown: {
        sleepPoints,
        energyPoints,
        sorenessPoints,
      },
    };
  }
}

module.exports = { RecoveryModel };
