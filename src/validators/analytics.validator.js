const { query, param } = require('express-validator');

const overviewQueryValidation = [
  query('timeframe')
    .optional()
    .isIn(['7d', '30d', '90d', 'all'])
    .withMessage('timeframe must be 7d, 30d, 90d, or all'),
];

const overloadQueryValidation = [
  param('exerciseId')
    .isInt({ min: 1 })
    .withMessage('exerciseId must be a positive integer')
    .toInt(),
  query('targetReps')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('targetReps must be an integer between 1 and 50')
    .toInt(),
];

const strengthCurveValidation = [
  param('exerciseId')
    .isInt({ min: 1 })
    .withMessage('exerciseId must be a positive integer')
    .toInt(),
  query('timeframe')
    .optional()
    .isIn(['7d', '30d', '90d', 'all'])
    .withMessage('timeframe must be 7d, 30d, 90d, or all'),
];

module.exports = {
  overviewQueryValidation,
  overloadQueryValidation,
  strengthCurveValidation,
};
