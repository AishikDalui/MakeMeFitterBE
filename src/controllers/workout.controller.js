const { WorkoutModel } = require('../models/workout.model');

/**
 * POST /api/v1/workouts
 * Log a completed workout session with sets in a single transaction
 * Automatically computes deterministic metrics (Volume load, 1RM, muscle tonnage, safety flags)
 */
async function logWorkout(req, res, next) {
  try {
    const {
      routineId,
      name,
      startedAt,
      completedAt,
      overallMood,
      sessionRpe,
      notes,
      sets,
    } = req.body;

    const workout = await WorkoutModel.create({
      userId: req.user.id,
      routineId,
      name,
      startedAt,
      completedAt,
      overallMood,
      sessionRpe,
      notes,
      sets,
    });

    res.status(201).json({
      success: true,
      message: 'Workout logged and analyzed successfully.',
      data: { workout },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workouts
 * List past workouts for authenticated user
 */
async function listWorkouts(req, res, next) {
  try {
    const { page = 1, limit = 20, startDate, endDate } = req.query;

    const result = await WorkoutModel.listByUserId(req.user.id, {
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 20,
      startDate,
      endDate,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workouts/:id
 * Get single workout session with all sets and deterministic metrics
 */
async function getWorkoutById(req, res, next) {
  try {
    const workout = await WorkoutModel.findById(req.params.id, req.user.id);

    if (!workout) {
      return res.status(404).json({
        success: false,
        error: 'Workout not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: { workout },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/workouts/:id
 * Delete a workout session and cascade sets
 */
async function deleteWorkout(req, res, next) {
  try {
    const deleted = await WorkoutModel.delete(req.params.id, req.user.id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Workout not found.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Workout deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/exercises/:id/history
 * Pre-fill previous session weights/reps (ghost values) and PR data for an exercise
 */
async function getExerciseHistory(req, res, next) {
  try {
    const exerciseId = parseInt(req.params.id, 10);
    const limit = parseInt(req.query.limit, 10) || 3;

    const history = await WorkoutModel.getExerciseHistory(req.user.id, exerciseId, limit);

    res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workouts/safety/flags
 * Retrieve active safety, pain, and fatigue guardrails for the user
 */
async function getSafetyFlags(req, res, next) {
  try {
    const days = parseInt(req.query.days, 10) || 14;
    const safety = await WorkoutModel.getSafetyFlags(req.user.id, days);

    res.status(200).json({
      success: true,
      data: safety,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  logWorkout,
  listWorkouts,
  getWorkoutById,
  deleteWorkout,
  getExerciseHistory,
  getSafetyFlags,
};
