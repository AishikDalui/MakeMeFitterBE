const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const {
  signupValidation,
  loginValidation,
  refreshValidation,
  oauthGoogleValidation,
  oauthAppleValidation,
  changePasswordValidation,
} = require('../validators/auth.validator');

// Public routes
router.post('/signup', signupValidation, validate, authController.signup);
router.post('/login', loginValidation, validate, authController.login);
router.post('/refresh', refreshValidation, validate, authController.refresh);
router.post('/oauth/google', oauthGoogleValidation, validate, authController.oauthGoogle);
router.post('/oauth/apple', oauthAppleValidation, validate, authController.oauthApple);

// Protected routes
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.post('/change-password', authenticate, changePasswordValidation, validate, authController.changePassword);
router.delete('/account', authenticate, authController.deleteAccount);

module.exports = router;
