const { query } = require('express-validator');

const exerciseSearchValidation = [
  query('search')
    .optional()
    .isString()
    .withMessage('search must be a string')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('search must be between 1 and 100 characters'),
  query('muscle')
    .optional()
    .isString()
    .withMessage('muscle must be a string')
    .trim(),
  query('equipment')
    .optional()
    .isString()
    .withMessage('equipment must be a string')
    .trim(),
  query('is_unilateral')
    .optional()
    .isBoolean()
    .withMessage('is_unilateral must be true or false')
    .toBoolean(),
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
];

module.exports = {
  exerciseSearchValidation,
};
