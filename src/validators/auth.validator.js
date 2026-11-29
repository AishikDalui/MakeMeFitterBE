const { body } = require('express-validator');

const signupValidation = [
  body('email')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  // H5 FIX: Add maximum password length to prevent bcrypt DoS (bcrypt truncates at 72 bytes)
  body('password')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be between 8 and 128 characters long')
    .matches(/[A-Z]/)
    .withMessage('Password must contain at least one uppercase letter')
    .matches(/[a-z]/)
    .withMessage('Password must contain at least one lowercase letter')
    .matches(/\d/)
    .withMessage('Password must contain at least one number'),
  body('firstName')
    .optional()
    .isLength({ min: 1, max: 100 })
    .withMessage('First name must be between 1 and 100 characters')
    .trim()
    .escape(),
  body('lastName')
    .optional()
    .isLength({ min: 1, max: 100 })
    .withMessage('Last name must be between 1 and 100 characters')
    .trim()
    .escape(),
];

const loginValidation = [
  body('email')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  // H5 FIX: Max length on login password too (prevents DoS via bcrypt.compare)
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ max: 128 })
    .withMessage('Password exceeds maximum length'),
];

const refreshValidation = [
  body('refreshToken')
    .notEmpty()
    .withMessage('Refresh token is required')
    .isLength({ max: 500 })
    .withMessage('Refresh token exceeds maximum length'),
];

const oauthGoogleValidation = [
  body('idToken')
    .isString()
    .notEmpty()
    .withMessage('idToken is required')
    .isLength({ max: 10000 })
    .withMessage('idToken exceeds maximum length'),
];

const oauthAppleValidation = [
  body('identityToken')
    .isString()
    .notEmpty()
    .withMessage('identityToken is required')
    .isLength({ max: 10000 })
    .withMessage('identityToken exceeds maximum length'),
  body('userMeta')
    .optional()
    .isObject()
    .withMessage('userMeta must be an object'),
];

const changePasswordValidation = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required')
    .isLength({ max: 128 })
    .withMessage('Password exceeds maximum length'),
  body('newPassword')
    .isLength({ min: 8, max: 128 })
    .withMessage('New password must be between 8 and 128 characters long')
    .matches(/[A-Z]/)
    .withMessage('New password must contain at least one uppercase letter')
    .matches(/[a-z]/)
    .withMessage('New password must contain at least one lowercase letter')
    .matches(/\d/)
    .withMessage('New password must contain at least one number'),
];

// H1 FIX: Account deletion requires password confirmation
const deleteAccountValidation = [
  body('confirmPassword')
    .optional() // Optional for OAuth-only users who have no password
    .isLength({ max: 128 })
    .withMessage('Password exceeds maximum length'),
  body('confirmPhrase')
    .equals('DELETE MY ACCOUNT')
    .withMessage('You must type "DELETE MY ACCOUNT" to confirm account deletion'),
];

module.exports = {
  signupValidation,
  loginValidation,
  refreshValidation,
  oauthGoogleValidation,
  oauthAppleValidation,
  changePasswordValidation,
  deleteAccountValidation,
};
