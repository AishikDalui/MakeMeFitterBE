const { param } = require('express-validator');

const getPRMilestoneValidator = [
  param('exerciseId')
    .isInt({ min: 1 })
    .withMessage('exerciseId must be a valid positive integer')
    .toInt(),
];

module.exports = {
  getPRMilestoneValidator,
};
