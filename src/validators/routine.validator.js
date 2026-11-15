const { body, param } = require('express-validator');

const createRoutineValidation = [
  body('name')
    .notEmpty()
    .withMessage('Routine name is required')
    .isString()
    .withMessage('Routine name must be a string')
    .isLength({ min: 1, max: 150 })
    .withMessage('Routine name must be between 1 and 150 characters')
    .trim(),
  body('description')
    .optional({ nullable: true })
    .isString()
    .withMessage('Description must be a string')
    .trim(),
  body('exercises')
    .optional()
    .isArray()
    .withMessage('Exercises must be an array'),
  body('exercises.*.exerciseId')
    .if(body('exercises').exists())
    .custom((val, { req, path }) => {
      // Allow either exerciseId or exercise_id
      const index = path.match(/\d+/)[0];
      const item = req.body.exercises[index];
      const exId = item.exerciseId !== undefined ? item.exerciseId : item.exercise_id;
      if (!Number.isInteger(Number(exId)) || Number(exId) <= 0) {
        throw new Error('Each exercise must specify a valid exerciseId');
      }
      return true;
    }),
  body('exercises.*.targetSets')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('Target sets must be between 1 and 50'),
  body('exercises.*.restSeconds')
    .optional()
    .isInt({ min: 0, max: 1800 })
    .withMessage('Rest seconds must be between 0 and 1800'),
];

const updateRoutineValidation = [
  param('id')
    .isUUID()
    .withMessage('Invalid routine ID format (UUID expected)'),
  body('name')
    .optional()
    .isString()
    .withMessage('Routine name must be a string')
    .isLength({ min: 1, max: 150 })
    .withMessage('Routine name must be between 1 and 150 characters')
    .trim(),
  body('description')
    .optional({ nullable: true })
    .isString()
    .withMessage('Description must be a string')
    .trim(),
  body('exercises')
    .optional()
    .isArray()
    .withMessage('Exercises must be an array'),
  body('exercises.*.exerciseId')
    .if(body('exercises').exists())
    .custom((val, { req, path }) => {
      const index = path.match(/\d+/)[0];
      const item = req.body.exercises[index];
      const exId = item.exerciseId !== undefined ? item.exerciseId : item.exercise_id;
      if (!Number.isInteger(Number(exId)) || Number(exId) <= 0) {
        throw new Error('Each exercise must specify a valid exerciseId');
      }
      return true;
    }),
  body('exercises.*.targetSets')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('Target sets must be between 1 and 50'),
  body('exercises.*.restSeconds')
    .optional()
    .isInt({ min: 0, max: 1800 })
    .withMessage('Rest seconds must be between 0 and 1800'),
  body().custom((value, { req }) => {
    const hasName = req.body.name !== undefined;
    const hasDesc = req.body.description !== undefined;
    const hasExercises = req.body.exercises !== undefined;
    if (!hasName && !hasDesc && !hasExercises) {
      throw new Error('At least one field (name, description, or exercises) must be provided for update');
    }
    return true;
  }),
];

const routineIdParamValidation = [
  param('id')
    .isUUID()
    .withMessage('Invalid routine ID format (UUID expected)'),
];

module.exports = {
  createRoutineValidation,
  updateRoutineValidation,
  routineIdParamValidation,
};
