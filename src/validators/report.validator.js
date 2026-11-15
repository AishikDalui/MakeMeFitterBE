const { query, param, body } = require('express-validator');

const listReportsValidator = [
  query('limit')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('Limit must be an integer between 1 and 50')
    .toInt(),
];

const getReportByIdValidator = [
  param('id')
    .isUUID()
    .withMessage('Report ID must be a valid UUID'),
];

const generateReportValidator = [
  body('weekStartDate')
    .optional()
    .isISO8601()
    .withMessage('weekStartDate must be a valid ISO 8601 date string (YYYY-MM-DD)'),
  body('async')
    .optional()
    .isBoolean()
    .withMessage('async must be a boolean')
    .toBoolean(),
];

module.exports = {
  listReportsValidator,
  getReportByIdValidator,
  generateReportValidator,
};
