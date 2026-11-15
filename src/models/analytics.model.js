const db = require('../config/database');
const OverloadEngine = require('../services/overloadEngine');
const { WorkoutModel } = require('./workout.model');
const { UserModel } = require('./user.model');

class AnalyticsModel {
  /**
   * Calculate timeframe SQL interval condition
   */
  static getTimeframeInterval(timeframe = '30d') {
    switch (timeframe.toLowerCase()) {
      case '7d':
        return "NOW() - INTERVAL '7 days'";
      case '30d':
        return "NOW() - INTERVAL '30 days'";
      case '90d':
        return "NOW() - INTERVAL '90 days'";
      case 'all':
      default:
        return "'1970-01-01'::timestamptz";
    }
  }

  /**
   * Get progressive overload recommendation for a specific exercise (BE-302)
   */
  static async getOverloadRecommendation(userId, exerciseId, { targetReps = 8 } = {}) {
    // 1. Fetch user unit preference
    const user = await UserModel.findById(userId);
    const unitPref = user?.unit_pref || 'kg';

    // 2. Fetch exercise details
    const exRes = await db.query(
      `SELECT id, name, primary_muscle_group FROM exercises WHERE id = $1`,
      [exerciseId]
    );
    if (exRes.rows.length === 0) {
      return null;
    }
    const exercise = exRes.rows[0];

    // 3. Fetch past 3 sessions history
    const historyData = await WorkoutModel.getExerciseHistory(userId, exerciseId, 3);

    // 4. Evaluate through OverloadEngine
    return OverloadEngine.evaluateOverload({
      exerciseId: parseInt(exerciseId, 10),
      exerciseName: exercise.name,
      recentSessions: historyData.history || [],
      targetReps: parseInt(targetReps, 10) || 8,
      unitPref,
    });
  }

  /**
   * Get full analytics overview (BE-303)
   */
  static async getOverview(userId, { timeframe = '30d' } = {}) {
    const intervalSql = this.getTimeframeInterval(timeframe);

    // 1. Summary Metrics & Time Series
    const sessionsQuery = `
      SELECT 
        ws.id,
        ws.name,
        ws.started_at,
        ws.completed_at,
        ws.overall_mood,
        ws.session_rpe,
        COALESCE((ws.deterministic_metrics->>'totalVolumeKg')::numeric, 0) AS total_volume_kg,
        COALESCE((ws.deterministic_metrics->>'workingVolumeKg')::numeric, 0) AS working_volume_kg,
        COALESCE((ws.deterministic_metrics->>'totalReps')::int, 0) AS total_reps,
        COALESCE((ws.deterministic_metrics->>'workingSetsCount')::int, 0) AS working_sets_count,
        ws.deterministic_metrics->'muscleGroupTonnage' AS muscle_tonnage,
        ws.deterministic_metrics->'muscleGroupSets' AS muscle_sets
      FROM workout_sessions ws
      WHERE ws.user_id = $1 AND ws.started_at >= ${intervalSql}
      ORDER BY ws.started_at ASC
    `;
    const sessionsRes = await db.query(sessionsQuery, [userId]);
    const sessions = sessionsRes.rows;

    let totalVolumeKg = 0;
    let totalWorkingSets = 0;
    let totalReps = 0;
    let rpeSum = 0;
    let rpeCount = 0;
    let moodSum = 0;
    let moodCount = 0;

    const volumeLoadTimeSeries = [];
    const muscleGroupTonnageAgg = {};
    const muscleGroupSetsAgg = {};

    for (const s of sessions) {
      const vol = parseFloat(s.total_volume_kg) || 0;
      totalVolumeKg += vol;
      totalWorkingSets += parseInt(s.working_sets_count, 10) || 0;
      totalReps += parseInt(s.total_reps, 10) || 0;

      if (s.session_rpe) {
        rpeSum += parseInt(s.session_rpe, 10);
        rpeCount++;
      }
      if (s.overall_mood) {
        moodSum += parseInt(s.overall_mood, 10);
        moodCount++;
      }

      volumeLoadTimeSeries.push({
        date: s.started_at,
        volumeKg: Math.round(vol * 100) / 100,
        sessionName: s.name || 'Workout Session',
        sessionId: s.id,
      });

      // Aggregate muscle groups
      const mTonnage = s.muscle_tonnage || {};
      for (const [mg, val] of Object.entries(mTonnage)) {
        muscleGroupTonnageAgg[mg] = (muscleGroupTonnageAgg[mg] || 0) + (parseFloat(val) || 0);
      }

      const mSets = s.muscle_sets || {};
      for (const [mg, val] of Object.entries(mSets)) {
        muscleGroupSetsAgg[mg] = (muscleGroupSetsAgg[mg] || 0) + (parseInt(val, 10) || 0);
      }
    }

    // 2. Format muscle group distribution for charts
    const muscleGroupDistribution = Object.keys(muscleGroupTonnageAgg).map((mg) => {
      const tonnage = Math.round(muscleGroupTonnageAgg[mg] * 100) / 100;
      const percentage = totalVolumeKg > 0 ? Math.round((tonnage / totalVolumeKg) * 1000) / 10 : 0;
      return {
        muscleGroup: mg,
        tonnageKg: tonnage,
        workingSets: muscleGroupSetsAgg[mg] || 0,
        volumePercentage: percentage,
      };
    }).sort((a, b) => b.tonnageKg - a.tonnageKg);

    // 3. Weekly Consistency (Workouts per calendar week)
    const consistencyQuery = `
      SELECT 
        DATE_TRUNC('week', started_at) AS week_start,
        COUNT(id)::int AS workouts_count,
        COALESCE(SUM((deterministic_metrics->>'totalVolumeKg')::numeric), 0) AS week_volume_kg
      FROM workout_sessions
      WHERE user_id = $1 AND started_at >= ${intervalSql}
      GROUP BY DATE_TRUNC('week', started_at)
      ORDER BY week_start ASC
    `;
    const consistencyRes = await db.query(consistencyQuery, [userId]);
    const weeklyConsistency = consistencyRes.rows.map((row) => ({
      weekStart: row.week_start,
      workoutsCount: row.workouts_count,
      weekVolumeKg: Math.round(parseFloat(row.week_volume_kg) * 100) / 100,
    }));

    // 4. Strength Progression on top logged exercises
    const strengthQuery = `
      SELECT 
        es.exercise_id,
        e.name AS exercise_name,
        e.primary_muscle_group,
        COUNT(DISTINCT ws.id)::int AS sessions_count,
        MAX(es.weight_kg * (1 + es.reps / 30.0)) AS max_e1rm
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      JOIN exercises e ON es.exercise_id = e.id
      WHERE ws.user_id = $1 
        AND ws.started_at >= ${intervalSql}
        AND es.is_warmup = FALSE
      GROUP BY es.exercise_id, e.name, e.primary_muscle_group
      ORDER BY sessions_count DESC, max_e1rm DESC
      LIMIT 5
    `;
    const strengthRes = await db.query(strengthQuery, [userId]);
    const topExercises = strengthRes.rows;

    const strengthProgression = [];
    for (const ex of topExercises) {
      const historyQuery = `
        SELECT 
          ws.started_at AS date,
          es.weight_kg,
          es.reps,
          ROUND((es.weight_kg * (1 + es.reps / 30.0))::numeric, 2) AS estimated_1rm
        FROM exercise_sets es
        JOIN workout_sessions ws ON es.session_id = ws.id
        WHERE ws.user_id = $1 
          AND es.exercise_id = $2
          AND ws.started_at >= ${intervalSql}
          AND es.is_warmup = FALSE
        ORDER BY ws.started_at ASC, estimated_1rm DESC
      `;
      const histRes = await db.query(historyQuery, [userId, ex.exercise_id]);

      // Take best set per session date
      const sessionMap = new Map();
      for (const row of histRes.rows) {
        const dateKey = new Date(row.date).toISOString().split('T')[0];
        const currentBest = sessionMap.get(dateKey);
        const e1rm = parseFloat(row.estimated_1rm);
        if (!currentBest || e1rm > currentBest.estimated1RM) {
          sessionMap.set(dateKey, {
            date: row.date,
            weightKg: parseFloat(row.weight_kg),
            reps: row.reps,
            estimated1RM: e1rm,
          });
        }
      }

      const points = Array.from(sessionMap.values()).sort((a, b) => new Date(a.date) - new Date(b.date));
      const starting1RM = points.length > 0 ? points[0].estimated1RM : 0;
      const latest1RM = points.length > 0 ? points[points.length - 1].estimated1RM : 0;
      const delta1RM = Math.round((latest1RM - starting1RM) * 100) / 100;

      strengthProgression.push({
        exerciseId: ex.exercise_id,
        exerciseName: ex.exercise_name,
        primaryMuscleGroup: ex.primary_muscle_group,
        sessionsCount: ex.sessions_count,
        maxEstimated1RM: Math.round(parseFloat(ex.max_e1rm) * 100) / 100,
        startingEstimated1RM: starting1RM,
        currentEstimated1RM: latest1RM,
        deltaKg: delta1RM,
        deltaPercent: starting1RM > 0 ? Math.round((delta1RM / starting1RM) * 1000) / 10 : 0,
        dataPoints: points,
      });
    }

    return {
      timeframe,
      summary: {
        totalWorkouts: sessions.length,
        totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
        totalWorkingSets,
        totalReps,
        averageWorkoutRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
        averageMood: moodCount > 0 ? Math.round((moodSum / moodCount) * 10) / 10 : null,
      },
      volumeLoadTimeSeries,
      muscleGroupDistribution,
      weeklyConsistency,
      strengthProgression,
    };
  }

  /**
   * Get strength curve and PRs for a specific exercise (BE-303)
   */
  static async getStrengthCurve(userId, exerciseId, { timeframe = '30d' } = {}) {
    const intervalSql = this.getTimeframeInterval(timeframe);

    const exRes = await db.query(
      `SELECT id, name, primary_muscle_group, equipment_type FROM exercises WHERE id = $1`,
      [exerciseId]
    );
    if (exRes.rows.length === 0) {
      return null;
    }
    const exercise = exRes.rows[0];

    // Fetch sets over timeframe
    const setsQuery = `
      SELECT 
        ws.id AS session_id,
        ws.started_at AS date,
        ws.name AS session_name,
        es.id AS set_id,
        es.set_order,
        es.weight_kg,
        es.reps,
        es.rpe,
        es.rir,
        es.is_warmup,
        es.is_failure,
        es.pain_reported,
        ROUND((es.weight_kg * es.reps)::numeric, 2) AS volume_load_kg,
        ROUND((es.weight_kg * (1 + es.reps / 30.0))::numeric, 2) AS estimated_1rm
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      WHERE ws.user_id = $1 
        AND es.exercise_id = $2
        AND ws.started_at >= ${intervalSql}
      ORDER BY ws.started_at ASC, es.set_order ASC
    `;
    const setsRes = await db.query(setsQuery, [userId, exerciseId]);

    // Group by session to produce clean progression line
    const sessionMap = new Map();
    let allTimeMaxWeight = 0;
    let allTimeMax1RM = 0;
    let allTimeMaxReps = 0;

    for (const set of setsRes.rows) {
      const weight = parseFloat(set.weight_kg);
      const reps = parseInt(set.reps, 10);
      const e1rm = parseFloat(set.estimated_1rm);
      const vol = parseFloat(set.volume_load_kg);

      if (!set.is_warmup) {
        if (weight > allTimeMaxWeight) allTimeMaxWeight = weight;
        if (e1rm > allTimeMax1RM) allTimeMax1RM = e1rm;
        if (reps > allTimeMaxReps) allTimeMaxReps = reps;
      }

      if (!sessionMap.has(set.session_id)) {
        sessionMap.set(set.session_id, {
          sessionId: set.session_id,
          sessionName: set.session_name,
          date: set.date,
          bestEstimated1RM: 0,
          bestWeightKg: 0,
          sessionVolumeKg: 0,
          setsCount: 0,
        });
      }

      const s = sessionMap.get(set.session_id);
      s.sessionVolumeKg += vol;
      s.setsCount++;
      if (!set.is_warmup && e1rm > s.bestEstimated1RM) {
        s.bestEstimated1RM = e1rm;
        s.bestWeightKg = weight;
      }
    }

    const curveData = Array.from(sessionMap.values()).map((s) => ({
      ...s,
      sessionVolumeKg: Math.round(s.sessionVolumeKg * 100) / 100,
    }));

    return {
      exerciseId: parseInt(exerciseId, 10),
      exerciseName: exercise.name,
      primaryMuscleGroup: exercise.primary_muscle_group,
      equipmentType: exercise.equipment_type,
      timeframe,
      personalRecord: {
        maxWeightKg: allTimeMaxWeight,
        maxEstimated1RM: allTimeMax1RM,
        maxReps: allTimeMaxReps,
      },
      curveData,
    };
  }
}

module.exports = { AnalyticsModel };
