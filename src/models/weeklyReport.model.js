const db = require('../config/database');
const AICoachService = require('../services/aiCoachService');
const CorrelationEngine = require('../services/correlationEngine');
const { UserModel } = require('./user.model');
const { WorkoutModel } = require('./workout.model');

class WeeklyReportModel {
  /**
   * Determine the Sunday start of the week for a given date
   */
  static getSundayWeekStart(date = new Date()) {
    const d = new Date(date);
    const day = d.getDay(); // 0 is Sunday
    const diff = d.getDate() - day;
    const sunday = new Date(d.setDate(diff));
    return sunday.toISOString().split('T')[0];
  }

  /**
   * Generate or refresh a Weekly AI Intelligence Report for a user
   */
  static async generateForUser(userId, customWeekStart = null) {
    const weekStartDate = customWeekStart || this.getSundayWeekStart();

    // 1. Fetch user profile
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    // 2. Fetch 4-week workout sessions
    const fourWeeksQuery = `
      SELECT 
        id, name, started_at, completed_at, overall_mood, session_rpe, deterministic_metrics
      FROM workout_sessions
      WHERE user_id = $1 
        AND started_at >= ($2::date - INTERVAL '28 days')
        AND started_at <= ($2::date + INTERVAL '7 days')
      ORDER BY started_at ASC
    `;
    const sessionsRes = await db.query(fourWeeksQuery, [userId, weekStartDate]);
    const sessions = sessionsRes.rows;

    // 3. Segment current week vs preceding 3 weeks
    const currentWeekSessions = sessions.filter(
      (s) => new Date(s.started_at) >= new Date(weekStartDate)
    );
    const previousSessions = sessions.filter(
      (s) => new Date(s.started_at) < new Date(weekStartDate)
    );

    // Aggregate current week metrics
    let currentWeekVol = 0;
    let currentWeekSets = 0;
    let currentWeekRpeSum = 0;
    let currentWeekRpeCount = 0;
    const currentMuscleTonnage = {};

    for (const s of currentWeekSessions) {
      const dm = s.deterministic_metrics || {};
      currentWeekVol += parseFloat(dm.totalVolumeKg) || 0;
      currentWeekSets += parseInt(dm.totalSetsCount, 10) || 0;
      if (dm.averageRPE) {
        currentWeekRpeSum += parseFloat(dm.averageRPE);
        currentWeekRpeCount++;
      }
      for (const [mg, val] of Object.entries(dm.muscleGroupTonnage || {})) {
        currentMuscleTonnage[mg] = (currentMuscleTonnage[mg] || 0) + (parseFloat(val) || 0);
      }
    }

    // Aggregate previous week volume for delta calculation
    let prevWeekVol = 0;
    for (const s of previousSessions) {
      const dm = s.deterministic_metrics || {};
      prevWeekVol += parseFloat(dm.totalVolumeKg) || 0;
    }
    const avgPrevWeekVol = previousSessions.length > 0 ? prevWeekVol / 3 : 0;
    const deltaPercent = avgPrevWeekVol > 0
      ? Math.round(((currentWeekVol - avgPrevWeekVol) / avgPrevWeekVol) * 1000) / 10
      : 0;

    const currentWeekMetrics = {
      totalVolumeKg: Math.round(currentWeekVol * 100) / 100,
      totalSetsCount: currentWeekSets,
      averageRPE: currentWeekRpeCount > 0 ? Math.round((currentWeekRpeSum / currentWeekRpeCount) * 10) / 10 : null,
      muscleGroupTonnage: currentMuscleTonnage,
      weekOverWeek: {
        previousAverageVolumeKg: Math.round(avgPrevWeekVol * 100) / 100,
        deltaPercent,
      },
    };

    // 4. Fetch safety flags & recovery correlations
    const safetyFlags = await WorkoutModel.getSafetyFlags(userId, 14);
    const recoveryCorrelations = await CorrelationEngine.analyzeUserCorrelations(userId, 28);

    // 5. Generate AI Summary Markdown & Recommendations
    const aiSummaryMarkdown = AICoachService.synthesizeWeeklyReportMarkdown({
      userProfile: user,
      fourWeekMetrics: sessions.map((s) => ({
        id: s.id,
        date: s.started_at,
        metrics: s.deterministic_metrics,
      })),
      safetyFlags,
      currentWeekMetrics,
      recoveryCorrelations,
    });

    const recommendationsJson = {
      executiveSummary: {
        weeklyVolumeKg: currentWeekMetrics.totalVolumeKg,
        volumeDeltaPercent: deltaPercent,
        averageRpe: currentWeekMetrics.averageRPE,
        hasPainAlert: safetyFlags.hasActivePainFlags,
      },
      actionPlan: [
        'Apply +2.5kg overload on movements where all sets hit target reps with RPE <= 8',
        'Balance anterior/posterior chain volume with at least 10 weekly sets per major group',
        'Keep working set RIR between 1-3 to prevent central fatigue accumulation',
        'Maintain minimum 7-8 hours nightly recovery sleep',
      ],
      safetyGuardrails: safetyFlags.safetyRecommendations,
    };

    const deterministicMetricsJson = {
      weekStartDate,
      currentWeekMetrics,
      fourWeekSessionCount: sessions.length,
      safetyFlagsSummary: {
        hasPain: safetyFlags.hasActivePainFlags,
        activePainCount: safetyFlags.activePainCount,
      },
      recoveryCorrelations: {
        correlationFlags: recoveryCorrelations.correlationFlags,
        insights: recoveryCorrelations.insights,
      },
    };

    // 6. Upsert into weekly_reports
    const upsertQuery = `
      INSERT INTO weekly_reports 
      (user_id, week_start_date, deterministic_metrics_json, ai_summary_markdown, recommendations_json)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (user_id, week_start_date) 
      DO UPDATE SET 
        deterministic_metrics_json = EXCLUDED.deterministic_metrics_json,
        ai_summary_markdown = EXCLUDED.ai_summary_markdown,
        recommendations_json = EXCLUDED.recommendations_json,
        created_at = NOW()
      RETURNING id, user_id, week_start_date, deterministic_metrics_json, ai_summary_markdown, recommendations_json, created_at
    `;
    const res = await db.query(upsertQuery, [
      userId,
      weekStartDate,
      JSON.stringify(deterministicMetricsJson),
      aiSummaryMarkdown,
      JSON.stringify(recommendationsJson),
    ]);

    return res.rows[0];
  }

  /**
   * List weekly reports for a user
   */
  static async findByUserId(userId, limit = 10) {
    const res = await db.query(
      `SELECT id, user_id, week_start_date, deterministic_metrics_json, ai_summary_markdown, recommendations_json, created_at
       FROM weekly_reports
       WHERE user_id = $1
       ORDER BY week_start_date DESC
       LIMIT $2`,
      [userId, limit]
    );
    return res.rows;
  }

  /**
   * Find latest weekly report for a user
   */
  static async findLatestByUserId(userId) {
    const res = await db.query(
      `SELECT id, user_id, week_start_date, deterministic_metrics_json, ai_summary_markdown, recommendations_json, created_at
       FROM weekly_reports
       WHERE user_id = $1
       ORDER BY week_start_date DESC
       LIMIT 1`,
      [userId]
    );
    return res.rows[0] || null;
  }

  /**
   * Find a specific weekly report by ID and userId
   */
  static async findById(id, userId) {
    const res = await db.query(
      `SELECT id, user_id, week_start_date, deterministic_metrics_json, ai_summary_markdown, recommendations_json, created_at
       FROM weekly_reports
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return res.rows[0] || null;
  }
}

module.exports = { WeeklyReportModel };
