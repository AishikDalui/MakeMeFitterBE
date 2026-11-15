const db = require('../config/database');

class RoutineModel {
  /**
   * Create a new routine with optional nested exercises (transactional)
   */
  static async create({ userId, name, description, exercises = [] }) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      const routineRes = await client.query(
        `INSERT INTO routines (user_id, name, description)
         VALUES ($1, $2, $3)
         RETURNING id, user_id, name, description, created_at, updated_at`,
        [userId, name, description || null]
      );
      const routine = routineRes.rows[0];

      const routineExercises = [];
      if (Array.isArray(exercises) && exercises.length > 0) {
        for (let i = 0; i < exercises.length; i++) {
          const ex = exercises[i];
          const order = ex.orderInRoutine || ex.order || i + 1;
          const targetSets = ex.targetSets || ex.target_sets || 3;
          const targetReps = ex.targetReps || ex.target_reps || '8-12';
          const restSeconds = ex.restSeconds !== undefined ? ex.restSeconds : (ex.rest_seconds !== undefined ? ex.rest_seconds : 90);
          const notes = ex.notes || null;
          const exerciseId = ex.exerciseId || ex.exercise_id;

          const reRes = await client.query(
            `INSERT INTO routine_exercises 
             (routine_id, exercise_id, order_in_routine, target_sets, target_reps, rest_seconds, notes)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id, routine_id, exercise_id, order_in_routine, target_sets, target_reps, rest_seconds, notes, created_at`,
            [routine.id, exerciseId, order, targetSets, targetReps.toString(), restSeconds, notes]
          );
          routineExercises.push(reRes.rows[0]);
        }
      }

      await client.query('COMMIT');

      // Fetch full routine with enriched exercise metadata
      return await this.findById(routine.id, userId);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Find all routines for a specific user
   */
  static async findByUserId(userId) {
    const query = `
      SELECT 
        r.id,
        r.user_id,
        r.name,
        r.description,
        r.created_at,
        r.updated_at,
        COUNT(re.id)::int AS exercise_count
      FROM routines r
      LEFT JOIN routine_exercises re ON r.id = re.routine_id
      WHERE r.user_id = $1
      GROUP BY r.id
      ORDER BY r.created_at DESC
    `;
    const result = await db.query(query, [userId]);
    return result.rows;
  }

  /**
   * Find a single routine by ID and userId, with all nested exercises enriched
   */
  static async findById(id, userId) {
    const routineQuery = `
      SELECT id, user_id, name, description, created_at, updated_at
      FROM routines
      WHERE id = $1 AND user_id = $2
    `;
    const routineRes = await db.query(routineQuery, [id, userId]);
    if (routineRes.rows.length === 0) {
      return null;
    }

    const routine = routineRes.rows[0];

    const exercisesQuery = `
      SELECT 
        re.id,
        re.routine_id,
        re.exercise_id,
        re.order_in_routine,
        re.target_sets,
        re.target_reps,
        re.rest_seconds,
        re.notes,
        re.created_at,
        e.name AS exercise_name,
        e.primary_muscle_group,
        e.secondary_muscle_groups,
        e.equipment_type,
        e.is_unilateral
      FROM routine_exercises re
      JOIN exercises e ON re.exercise_id = e.id
      WHERE re.routine_id = $1
      ORDER BY re.order_in_routine ASC
    `;
    const exercisesRes = await db.query(exercisesQuery, [id]);
    routine.exercises = exercisesRes.rows;

    return routine;
  }

  /**
   * Update a routine and optionally replace its exercise items (transactional)
   */
  static async update(id, userId, { name, description, exercises }) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      // Check existence & ownership
      const checkRes = await client.query(
        `SELECT id FROM routines WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      if (checkRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      // Update routine fields
      const setClauses = [];
      const values = [];
      let idx = 1;

      if (name !== undefined) {
        setClauses.push(`name = $${idx}`);
        values.push(name);
        idx++;
      }
      if (description !== undefined) {
        setClauses.push(`description = $${idx}`);
        values.push(description);
        idx++;
      }

      setClauses.push(`updated_at = NOW()`);
      values.push(id, userId);

      await client.query(
        `UPDATE routines
         SET ${setClauses.join(', ')}
         WHERE id = $${idx} AND user_id = $${idx + 1}`,
        values
      );

      // If exercises array is provided, replace routine_exercises
      if (Array.isArray(exercises)) {
        await client.query(`DELETE FROM routine_exercises WHERE routine_id = $1`, [id]);

        for (let i = 0; i < exercises.length; i++) {
          const ex = exercises[i];
          const order = ex.orderInRoutine || ex.order || i + 1;
          const targetSets = ex.targetSets || ex.target_sets || 3;
          const targetReps = ex.targetReps || ex.target_reps || '8-12';
          const restSeconds = ex.restSeconds !== undefined ? ex.restSeconds : (ex.rest_seconds !== undefined ? ex.rest_seconds : 90);
          const notes = ex.notes || null;
          const exerciseId = ex.exerciseId || ex.exercise_id;

          await client.query(
            `INSERT INTO routine_exercises 
             (routine_id, exercise_id, order_in_routine, target_sets, target_reps, rest_seconds, notes)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [id, exerciseId, order, targetSets, targetReps.toString(), restSeconds, notes]
          );
        }
      }

      await client.query('COMMIT');

      return await this.findById(id, userId);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Delete a routine by ID and userId
   */
  static async delete(id, userId) {
    const result = await db.query(
      `DELETE FROM routines WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, userId]
    );
    return result.rowCount > 0;
  }
}

module.exports = { RoutineModel };
