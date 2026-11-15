const express = require('express');
const router = express.Router();
const workoutController = require('../controllers/workout.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  createWorkoutValidation,
  listWorkoutsValidation,
  workoutIdParamValidation,
  exerciseHistoryParamValidation,
} = require('../validators/workout.validator');

// All workout endpoints require user authentication
router.use(authenticate);

// Safety & fatigue flags (must come before /:id)
router.get('/safety/flags', workoutController.getSafetyFlags);

// Exercise history pre-fill alias (also mounted on /api/v1/exercises/:id/history)
router.get('/exercises/:id/history', exerciseHistoryParamValidation, validate, workoutController.getExerciseHistory);

// Workout CRUD
router.post('/', createWorkoutValidation, validate, workoutController.logWorkout);
router.get('/', listWorkoutsValidation, validate, workoutController.listWorkouts);
router.get('/:id', workoutIdParamValidation, validate, workoutController.getWorkoutById);
router.delete('/:id', workoutIdParamValidation, validate, workoutController.deleteWorkout);

module.exports = router;
