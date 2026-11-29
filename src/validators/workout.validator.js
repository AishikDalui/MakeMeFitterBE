const { body, param, query } = require('express-validator');

const createWorkoutValidation = [
  body('name')
    .optional({ nullable: true })
    .isString()
    .withMessage('Workout name must be a string')
    .isLength({ max: 150 })
    .withMessage('Workout name cannot exceed 150 characters')
    .trim(),
  body('routineId')
    .optional({ nullable: true })
    .isUUID()
    .withMessage('routineId must be a valid UUID'),
  body('startedAt')
    .optional()
    .isISO8601()
    .withMessage('startedAt must be a valid ISO 8601 date string'),
  body('completedAt')
    .optional({ nullable: true })
    .isISO8601()
    .withMessage('completedAt must be a valid ISO 8601 date string'),
  body('overallMood')
    .optional({ nullable: true })
    .isInt({ min: 1, max: 5 })
    .withMessage('overallMood must be an integer between 1 and 5'),
  body('sessionRpe')
    .optional({ nullable: true })
    .isInt({ min: 1, max: 10 })
    .withMessage('sessionRpe must be an integer between 1 and 10'),
  // M4 FIX: Limit notes text field length
  body('notes')
    .optional({ nullable: true })
    .isString()
    .withMessage('notes must be a string')
    .isLength({ max: 5000 })
    .withMessage('notes cannot exceed 5000 characters')
    .trim(),
  // M6 FIX: Limit sets array size to prevent abuse
  body('sets')
    .isArray({ min: 1, max: 100 })
    .withMessage('sets must be a non-empty array with at most 100 items'),
  body('sets.*.exerciseId')
    .custom((val, { req, path }) => {
      const index = path.match(/\d+/)[0];
      const item = req.body.sets[index];
      const exId = item.exerciseId !== undefined ? item.exerciseId : item.exercise_id;
      if (!Number.isInteger(Number(exId)) || Number(exId) <= 0) {
        throw new Error('Each set must have a valid positive exerciseId');
      }
      return true;
    }),
  body('sets.*.weightKg')
    .optional()
    // M4 FIX: Add reasonable max weight (prevent absurd values)
    .isFloat({ min: 0, max: 2000 })
    .withMessage('weightKg must be a number between 0 and 2000'),
  body('sets.*.reps')
    .optional()
    .isInt({ min: 0, max: 500 })
    .withMessage('reps must be an integer between 0 and 500'),
  body('sets.*.rpe')
    .optional({ nullable: true })
    .isFloat({ min: 1, max: 10 })
    .withMessage('rpe must be a number between 1.0 and 10.0'),
  body('sets.*.rir')
    .optional({ nullable: true })
    .isInt({ min: 0, max: 10 })
    .withMessage('rir must be an integer between 0 and 10'),
  body('sets.*.isWarmup')
    .optional()
    .isBoolean()
    .withMessage('isWarmup must be a boolean'),
  body('sets.*.isFailure')
    .optional()
    .isBoolean()
    .withMessage('isFailure must be a boolean'),
  body('sets.*.painReported')
    .optional()
    .isBoolean()
    .withMessage('painReported must be a boolean'),
];

const listWorkoutsValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100')
    .toInt(),
  query('startDate')
    .optional()
    .isISO8601()
    .withMessage('startDate must be a valid ISO 8601 date'),
  query('endDate')
    .optional()
    .isISO8601()
    .withMessage('endDate must be a valid ISO 8601 date'),
];

const workoutIdParamValidation = [
  param('id')
    .isUUID()
    .withMessage('Invalid workout ID format (UUID expected)'),
];

const exerciseHistoryParamValidation = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('exercise ID must be a positive integer')
    .toInt(),
];

module.exports = {
  createWorkoutValidation,
  listWorkoutsValidation,
  workoutIdParamValidation,
  exerciseHistoryParamValidation,
};
