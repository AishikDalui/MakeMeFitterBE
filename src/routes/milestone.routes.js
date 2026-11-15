const express = require('express');
const router = express.Router();
const MilestoneController = require('../controllers/milestone.controller');
const { getPRMilestoneValidator } = require('../validators/milestone.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// Overall milestone summary (30d transformation, streaks, PRs, badges)
router.get('/', MilestoneController.getMilestonesOverview);

// Consistency streak breakdown
router.get('/streak', MilestoneController.getStreakMilestone);

// Shareable PR celebration card for single exercise
router.get('/pr/:exerciseId', getPRMilestoneValidator, validate, MilestoneController.getPRMilestone);

module.exports = router;
