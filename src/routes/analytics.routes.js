const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analytics.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  overviewQueryValidation,
  overloadQueryValidation,
  strengthCurveValidation,
} = require('../validators/analytics.validator');

// All analytics routes require authentication
router.use(authenticate);

// Overview charts & time series (BE-303)
router.get('/overview', overviewQueryValidation, validate, analyticsController.getOverview);

// Progressive overload recommendation & plateau detection (BE-302)
router.get('/overload/:exerciseId', overloadQueryValidation, validate, analyticsController.getOverloadRecommendation);

// Single exercise strength progression curve (BE-303)
router.get('/strength/:exerciseId', strengthCurveValidation, validate, analyticsController.getStrengthCurve);

module.exports = router;
