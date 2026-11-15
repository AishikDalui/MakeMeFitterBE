const { body, query } = require('express-validator');

const upsertRecoveryValidator = [
  body('logDate')
    .optional()
    .isISO8601()
    .withMessage('logDate must be a valid ISO 8601 date string (YYYY-MM-DD)'),
  body('sleepHours')
    .optional()
    .isFloat({ min: 0, max: 24 })
    .withMessage('sleepHours must be a number between 0 and 24')
    .toFloat(),
  body('sorenessScore')
    .optional()
    .isInt({ min: 1, max: 5 })
    .withMessage('sorenessScore must be an integer between 1 and 5')
    .toInt(),
  body('energyLevel')
    .optional()
    .isInt({ min: 1, max: 5 })
    .withMessage('energyLevel must be an integer between 1 and 5')
    .toInt(),
  body('bodyWeightKg')
    .optional()
    .isFloat({ min: 20, max: 500 })
    .withMessage('bodyWeightKg must be a positive number between 20 and 500')
    .toFloat(),
  body().custom((val, { req }) => {
    const { sleepHours, sorenessScore, energyLevel, bodyWeightKg } = req.body;
    if (
      sleepHours === undefined &&
      sorenessScore === undefined &&
      energyLevel === undefined &&
      bodyWeightKg === undefined
    ) {
      throw new Error('At least one recovery metric (sleepHours, sorenessScore, energyLevel, bodyWeightKg) must be provided');
    }
    return true;
  }),
];

const listRecoveryValidator = [
  query('startDate')
    .optional()
    .isISO8601()
    .withMessage('startDate must be a valid ISO 8601 date'),
  query('endDate')
    .optional()
    .isISO8601()
    .withMessage('endDate must be a valid ISO 8601 date'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100')
    .toInt(),
];

module.exports = {
  upsertRecoveryValidator,
  listRecoveryValidator,
};
