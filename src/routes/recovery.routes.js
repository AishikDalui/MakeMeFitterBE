const express = require('express');
const router = express.Router();
const RecoveryController = require('../controllers/recovery.controller');
const {
  upsertRecoveryValidator,
  listRecoveryValidator,
} = require('../validators/recovery.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// Log or update recovery check-in
router.post('/', upsertRecoveryValidator, validate, RecoveryController.logRecovery);

// List recovery logs
router.get('/', listRecoveryValidator, validate, RecoveryController.listRecoveryLogs);

// Get today's check-in
router.get('/today', RecoveryController.getTodayRecovery);

// Get calculated readiness score
router.get('/readiness', RecoveryController.getReadiness);

// BE-502 Subjective-Objective Correlations
router.get('/correlations', RecoveryController.getCorrelations);

module.exports = router;
