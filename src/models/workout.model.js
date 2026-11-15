const db = require('../config/database');
const DeterministicEngine = require('../services/deterministicEngine');

class WorkoutModel {
  /**
   * Commit a completed workout session with all sets in a single transaction
   */
  static async create({
    userId,
    routineId = null,
    name = null,
    startedAt,
    completedAt = null,
    overallMood = null,
    sessionRpe = null,
    notes = null,
    sets = [],
  }) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      // 1. Insert workout session
      const sessionQuery = `
        INSERT INTO workout_sessions 
        (user_id, routine_id, name, started_at, completed_at, overall_mood, session_rpe, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, user_id, routine_id, name, started_at, completed_at, overall_mood, session_rpe, notes, created_at
      `;
      const sessionRes = await client.query(sessionQuery, [
        userId,
        routineId || null,
        name || null,
        startedAt || new Date().toISOString(),
        completedAt || new Date().toISOString(),
        overallMood || null,
        sessionRpe || null,
        notes || null,
      ]);
      const session = sessionRes.rows[0];

      // 2. Fetch exercise metadata for all referenced exercises to enrich calculation
      const exerciseIds = [...new Set(sets.map((s) => s.exerciseId || s.exercise_id))];
      const exerciseMetaMap = {};
      if (exerciseIds.length > 0) {
        const metaRes = await client.query(
          `SELECT id, name, primary_muscle_group, secondary_muscle_groups, equipment_type, is_unilateral
           FROM exercises WHERE id = ANY($1)`,
          [exerciseIds]
        );
        for (const ex of metaRes.rows) {
          exerciseMetaMap[ex.id] = ex;
        }
      }

      // 3. Insert exercise sets and build enriched sets array
      const insertedSets = [];
      const enrichedSets = [];

      for (let i = 0; i < sets.length; i++) {
        const set = sets[i];
        const exerciseId = set.exerciseId || set.exercise_id;
        const setOrder = set.setOrder !== undefined ? set.setOrder : (set.set_order !== undefined ? set.set_order : i + 1);
        const weightKg = parseFloat(set.weightKg !== undefined ? set.weightKg : set.weight_kg) || 0;
        const reps = parseInt(set.reps, 10) || 0;
        const rpe = set.rpe !== undefined && set.rpe !== null ? parseFloat(set.rpe) : null;
        const rir = set.rir !== undefined && set.rir !== null ? parseInt(set.rir, 10) : null;
        const isWarmup = Boolean(set.isWarmup !== undefined ? set.isWarmup : set.is_warmup);
        const isFailure = Boolean(set.isFailure !== undefined ? set.isFailure : set.is_failure);
        const painReported = Boolean(set.painReported !== undefined ? set.painReported : set.pain_reported);

        const setInsertQuery = `
          INSERT INTO exercise_sets
          (session_id, exercise_id, set_order, weight_kg, reps, rpe, rir, is_warmup, is_failure, pain_reported)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING id, session_id, exercise_id, set_order, weight_kg, reps, rpe, rir, is_warmup, is_failure, pain_reported, created_at
        `;
        const setRes = await client.query(setInsertQuery, [
          session.id,
          exerciseId,
          setOrder,
          weightKg,
          reps,
          rpe,
          rir,
          isWarmup,
          isFailure,
          painReported,
        ]);
        const insertedSet = setRes.rows[0];
        insertedSets.push(insertedSet);

        const exMeta = exerciseMetaMap[exerciseId] || {};
        enrichedSets.push({
          ...insertedSet,
          exercise_name: exMeta.name || `Exercise #${exerciseId}`,
          primary_muscle_group: exMeta.primary_muscle_group || 'other',
        });
      }

      // 4. Calculate previous week volume for week-over-week deltas
      const prevWeekQuery = `
        SELECT COALESCE(SUM((deterministic_metrics->>'totalVolumeKg')::numeric), 0) AS prev_vol
        FROM workout_sessions
        WHERE user_id = $1
          AND started_at >= ($2::timestamptz - INTERVAL '14 days')
          AND started_at < ($2::timestamptz - INTERVAL '7 days')
      `;
      const prevWeekRes = await client.query(prevWeekQuery, [userId, session.started_at]);
      const previousWeekVolume = parseFloat(prevWeekRes.rows[0]?.prev_vol) || 0;

      // 5. Compute deterministic metrics
      const deterministicMetrics = DeterministicEngine.computeSessionMetrics(enrichedSets, {
        previousWeekVolume,
      });

      // 6. Persist metrics in session record
      await client.query(
        `UPDATE workout_sessions SET deterministic_metrics = $1 WHERE id = $2`,
        [JSON.stringify(deterministicMetrics), session.id]
      );
      session.deterministic_metrics = deterministicMetrics;

      await client.query('COMMIT');

      // Return full session representation
      return await this.findById(session.id, userId);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Find a single workout session by ID with all sets and enriched exercises
   */
  static async findById(id, userId) {
    const sessionQuery = `
      SELECT 
        ws.id,
        ws.user_id,
        ws.routine_id,
        ws.name,
        ws.started_at,
        ws.completed_at,
        ws.overall_mood,
        ws.session_rpe,
        ws.notes,
        ws.deterministic_metrics,
        ws.created_at,
        r.name AS routine_name
      FROM workout_sessions ws
      LEFT JOIN routines r ON ws.routine_id = r.id
      WHERE ws.id = $1 AND ws.user_id = $2
    `;
    const sessionRes = await db.query(sessionQuery, [id, userId]);
    if (sessionRes.rows.length === 0) {
      return null;
    }

    const session = sessionRes.rows[0];

    const setsQuery = `
      SELECT 
        es.id,
        es.session_id,
        es.exercise_id,
        es.set_order,
        es.weight_kg,
        es.reps,
        es.rpe,
        es.rir,
        es.is_warmup,
        es.is_failure,
        es.pain_reported,
        es.created_at,
        e.name AS exercise_name,
        e.primary_muscle_group,
        e.secondary_muscle_groups,
        e.equipment_type,
        e.is_unilateral
      FROM exercise_sets es
      JOIN exercises e ON es.exercise_id = e.id
      WHERE es.session_id = $1
      ORDER BY es.set_order ASC
    `;
    const setsRes = await db.query(setsQuery, [id]);
    session.sets = setsRes.rows;

    return session;
  }

  /**
   * List past workouts for user with pagination and optional date filters
   */
  static async listByUserId(userId, { page = 1, limit = 20, startDate, endDate } = {}) {
    const conditions = ['ws.user_id = $1'];
    const values = [userId];
    let idx = 2;

    if (startDate) {
      conditions.push(`ws.started_at >= $${idx}`);
      values.push(startDate);
      idx++;
    }
    if (endDate) {
      conditions.push(`ws.started_at <= $${idx}`);
      values.push(endDate);
      idx++;
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // Total count
    const countRes = await db.query(
      `SELECT COUNT(*) FROM workout_sessions ws ${whereClause}`,
      values
    );
    const total = parseInt(countRes.rows[0].count, 10);

    const offset = (page - 1) * limit;
    const listQuery = `
      SELECT 
        ws.id,
        ws.user_id,
        ws.routine_id,
        ws.name,
        ws.started_at,
        ws.completed_at,
        ws.overall_mood,
        ws.session_rpe,
        ws.notes,
        ws.deterministic_metrics,
        ws.created_at,
        r.name AS routine_name,
        COUNT(es.id)::int AS total_sets,
        COALESCE(SUM(CASE WHEN es.is_warmup = FALSE THEN 1 ELSE 0 END), 0)::int AS working_sets
      FROM workout_sessions ws
      LEFT JOIN routines r ON ws.routine_id = r.id
      LEFT JOIN exercise_sets es ON ws.id = es.session_id
      ${whereClause}
      GROUP BY ws.id, r.name
      ORDER BY ws.started_at DESC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    values.push(limit, offset);

    const listRes = await db.query(listQuery, values);

    return {
      workouts: listRes.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Pre-fill history for a specific exercise (BE-202 requirement)
   * Returns sets performed in the most recent session(s) of this exercise by the user
   */
  static async getExerciseHistory(userId, exerciseId, sessionLimit = 3) {
    // 1. Find recent session IDs where this exercise was performed
    const sessionsQuery = `
      SELECT DISTINCT ws.id, ws.started_at, ws.name AS session_name
      FROM workout_sessions ws
      JOIN exercise_sets es ON ws.id = es.session_id
      WHERE ws.user_id = $1 AND es.exercise_id = $2
      ORDER BY ws.started_at DESC
      LIMIT $3
    `;
    const sessionsRes = await db.query(sessionsQuery, [userId, exerciseId, sessionLimit]);
    const recentSessions = sessionsRes.rows;

    if (recentSessions.length === 0) {
      return {
        exerciseId: parseInt(exerciseId, 10),
        sessionsCount: 0,
        history: [],
        personalRecord: null,
      };
    }

    const sessionIds = recentSessions.map((s) => s.id);

    // 2. Fetch the sets for these sessions
    const setsQuery = `
      SELECT 
        es.id,
        es.session_id,
        es.set_order,
        es.weight_kg,
        es.reps,
        es.rpe,
        es.rir,
        es.is_warmup,
        es.is_failure,
        es.pain_reported,
        es.created_at
      FROM exercise_sets es
      WHERE es.session_id = ANY($1) AND es.exercise_id = $2
      ORDER BY es.created_at ASC, es.set_order ASC
    `;
    const setsRes = await db.query(setsQuery, [sessionIds, exerciseId]);

    // 3. Group sets by session
    const history = recentSessions.map((s) => ({
      sessionId: s.id,
      sessionName: s.session_name,
      date: s.started_at,
      sets: setsRes.rows
        .filter((set) => set.session_id === s.id)
        .map((set) => ({
          setOrder: set.set_order,
          weightKg: parseFloat(set.weight_kg),
          reps: set.reps,
          rpe: set.rpe !== null ? parseFloat(set.rpe) : null,
          rir: set.rir,
          isWarmup: set.is_warmup,
          isFailure: set.is_failure,
          painReported: set.pain_reported,
          estimated1RM: DeterministicEngine.calculateEpley1RM(set.weight_kg, set.reps),
        })),
    }));

    // 4. Calculate all-time Personal Record for this exercise
    const prQuery = `
      SELECT 
        MAX(weight_kg) AS max_weight,
        MAX(reps) AS max_reps
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      WHERE ws.user_id = $1 AND es.exercise_id = $2 AND es.is_warmup = FALSE
    `;
    const prRes = await db.query(prQuery, [userId, exerciseId]);

    // Find best estimated 1RM across all time
    let maxEpley1RM = 0;
    for (const s of setsRes.rows) {
      if (!s.is_warmup) {
        const e1rm = DeterministicEngine.calculateEpley1RM(s.weight_kg, s.reps);
        if (e1rm > maxEpley1RM) maxEpley1RM = e1rm;
      }
    }

    return {
      exerciseId: parseInt(exerciseId, 10),
      sessionsCount: recentSessions.length,
      personalRecord: {
        maxWeightKg: parseFloat(prRes.rows[0]?.max_weight) || 0,
        maxReps: parseInt(prRes.rows[0]?.max_reps, 10) || 0,
        estimated1RM: maxEpley1RM,
      },
      history,
    };
  }

  /**
   * Safety and pain flags query (BE-203 requirement)
   * Fetches recent sets with pain_reported = true or extreme fatigue in past N days
   */
  static async getSafetyFlags(userId, days = 14) {
    const flagsQuery = `
      SELECT 
        es.id AS set_id,
        es.exercise_id,
        es.weight_kg,
        es.reps,
        es.rpe,
        es.pain_reported,
        es.created_at,
        ws.id AS session_id,
        ws.started_at,
        e.name AS exercise_name,
        e.primary_muscle_group
      FROM exercise_sets es
      JOIN workout_sessions ws ON es.session_id = ws.id
      JOIN exercises e ON es.exercise_id = e.id
      WHERE ws.user_id = $1
        AND ws.started_at >= (NOW() - ($2 || ' days')::interval)
        AND (es.pain_reported = TRUE OR es.rpe >= 9.5)
      ORDER BY ws.started_at DESC, es.set_order ASC
    `;
    const flagsRes = await db.query(flagsQuery, [userId, days]);

    const painIncidents = [];
    const extremeFatigueSets = [];
    const affectedExerciseIds = new Set();

    for (const row of flagsRes.rows) {
      if (row.pain_reported) {
        painIncidents.push({
          sessionId: row.session_id,
          exerciseId: row.exercise_id,
          exerciseName: row.exercise_name,
          primaryMuscleGroup: row.primary_muscle_group,
          weightKg: parseFloat(row.weight_kg),
          reps: row.reps,
          date: row.started_at,
        });
        affectedExerciseIds.add(row.exercise_id);
      }
      if (parseFloat(row.rpe) >= 9.5) {
        extremeFatigueSets.push({
          sessionId: row.session_id,
          exerciseId: row.exercise_id,
          exerciseName: row.exercise_name,
          rpe: parseFloat(row.rpe),
          weightKg: parseFloat(row.weight_kg),
          reps: row.reps,
          date: row.started_at,
        });
      }
    }

    return {
      timeframeDays: days,
      hasActivePainFlags: painIncidents.length > 0,
      hasExtremeFatigue: extremeFatigueSets.length > 0,
      activePainCount: painIncidents.length,
      affectedExercises: Array.from(affectedExerciseIds),
      painIncidents,
      extremeFatigueSets,
      safetyRecommendations: [
        ...(painIncidents.length > 0
          ? [
              'Pain reported on recent sessions. Progressive overload should be blocked for affected movements; consider regressing load or choosing safe substitutes.',
            ]
          : []),
        ...(extremeFatigueSets.length > 0
          ? ['RPE >= 9.5 reached in recent sets. Watch for overreaching and consider an active deload if fatigue persists.']
          : []),
      ],
    };
  }

  /**
   * Delete a workout session and cascade its sets
   */
  static async delete(id, userId) {
    const res = await db.query(
      `DELETE FROM workout_sessions WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, userId]
    );
    return res.rowCount > 0;
  }
}

module.exports = { WorkoutModel };
