const express = require('express');
const router = express.Router();
const routineController = require('../controllers/routine.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  createRoutineValidation,
  updateRoutineValidation,
  routineIdParamValidation,
} = require('../validators/routine.validator');

// All routine endpoints require authentication
router.use(authenticate);

router.post('/', createRoutineValidation, validate, routineController.createRoutine);
router.get('/', routineController.listRoutines);
router.get('/:id', routineIdParamValidation, validate, routineController.getRoutineById);
router.put('/:id', updateRoutineValidation, validate, routineController.updateRoutine);
router.patch('/:id', updateRoutineValidation, validate, routineController.updateRoutine);
router.delete('/:id', routineIdParamValidation, validate, routineController.deleteRoutine);

module.exports = router;
