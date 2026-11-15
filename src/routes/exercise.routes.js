const express = require('express');
const router = express.Router();
const exerciseController = require('../controllers/exercise.controller');
const workoutController = require('../controllers/workout.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const { exerciseSearchValidation } = require('../validators/exercise.validator');
const { exerciseHistoryParamValidation } = require('../validators/workout.validator');

// Metadata routes (placed before /:id)
router.get('/meta/muscle-groups', exerciseController.getMuscleGroups);
router.get('/meta/equipment-types', exerciseController.getEquipmentTypes);

// Exercise search & list
router.get('/', exerciseSearchValidation, validate, exerciseController.searchExercises);

// Exercise history for pre-filling ghost values (BE-202) - requires auth
router.get('/:id/history', authenticate, exerciseHistoryParamValidation, validate, workoutController.getExerciseHistory);

// Single exercise by ID
router.get('/:id', exerciseController.getExerciseById);

module.exports = router;
