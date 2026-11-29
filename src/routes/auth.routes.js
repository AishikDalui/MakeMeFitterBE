const express = require('express');
const rateLimit = require('express-rate-limit');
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
  deleteAccountValidation,
} = require('../validators/auth.validator');

// ============================================
// H3 FIX: Aggressive rate limiting on auth endpoints
// ============================================

// Login: 10 attempts per 15 minutes per IP (brute-force protection)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, error: 'Too many login attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

// Signup: 5 registrations per hour per IP (mass account creation prevention)
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { success: false, error: 'Too many registration attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Refresh / OAuth: 20 attempts per 15 minutes per IP
const tokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, error: 'Too many token requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Password change: 5 attempts per hour
const passwordChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { success: false, error: 'Too many password change attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Account deletion: 3 attempts per hour
const deleteAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: { success: false, error: 'Too many account deletion attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public routes (with per-endpoint rate limits)
router.post('/signup', signupLimiter, signupValidation, validate, authController.signup);
router.post('/login', loginLimiter, loginValidation, validate, authController.login);
router.post('/refresh', tokenLimiter, refreshValidation, validate, authController.refresh);
router.post('/oauth/google', tokenLimiter, oauthGoogleValidation, validate, authController.oauthGoogle);
router.post('/oauth/apple', tokenLimiter, oauthAppleValidation, validate, authController.oauthApple);

// Protected routes
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.post('/change-password', authenticate, passwordChangeLimiter, changePasswordValidation, validate, authController.changePassword);
router.delete('/account', authenticate, deleteAccountLimiter, deleteAccountValidation, validate, authController.deleteAccount);

module.exports = router;
