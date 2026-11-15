const { body } = require('express-validator');

const profileValidation = [
  body('experienceLevel')
    .optional({ nullable: true })
    .isIn(['beginner', 'intermediate', 'advanced'])
    .withMessage('experienceLevel must be beginner, intermediate, or advanced'),
  body('unitPref')
    .optional()
    .isIn(['kg', 'lbs'])
    .withMessage('unitPref must be kg or lbs'),
  body('primaryGoal')
    .optional({ nullable: true })
    .isString()
    .withMessage('primaryGoal must be a string')
    .isLength({ min: 1, max: 50 })
    .withMessage('primaryGoal must be between 1 and 50 characters')
    .trim(),
  body('trainingAgeMonths')
    .optional({ nullable: true })
    .isInt({ min: 0, max: 1200 })
    .withMessage('trainingAgeMonths must be an integer between 0 and 1200'),
  body('firstName')
    .optional({ nullable: true })
    .isString()
    .withMessage('firstName must be a string')
    .isLength({ min: 1, max: 100 })
    .withMessage('firstName must be between 1 and 100 characters')
    .trim(),
  body('lastName')
    .optional({ nullable: true })
    .isString()
    .withMessage('lastName must be a string')
    .isLength({ min: 1, max: 100 })
    .withMessage('lastName must be between 1 and 100 characters')
    .trim(),
];

module.exports = {
  profileValidation,
};
