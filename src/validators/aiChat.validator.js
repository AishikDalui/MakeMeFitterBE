const { body, query } = require('express-validator');

const chatQueryValidator = [
  body('query')
    .isString()
    .trim()
    .isLength({ min: 3, max: 500 })
    .withMessage('Query must be a string between 3 and 500 characters'),
  body('timeframeDays')
    .optional()
    .isInt({ min: 7, max: 90 })
    .withMessage('timeframeDays must be an integer between 7 and 90')
    .toInt(),
];

module.exports = {
  chatQueryValidator,
};
