const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const ReportController = require('../controllers/report.controller');
const {
  listReportsValidator,
  getReportByIdValidator,
  generateReportValidator,
} = require('../validators/report.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

// Dedicated rate limiter for heavy weekly report generation
const reportGenerateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: {
    success: false,
    error: 'Too many report generation requests. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(authenticate);

// List past weekly reports
router.get('/weekly', listReportsValidator, validate, ReportController.listWeeklyReports);

// Get latest weekly report
router.get('/weekly/latest', ReportController.getLatestWeeklyReport);

// Get single report by ID
router.get('/weekly/:id', getReportByIdValidator, validate, ReportController.getWeeklyReportById);

// On-demand weekly report generation
router.post('/weekly/generate', reportGenerateLimiter, generateReportValidator, validate, ReportController.generateWeeklyReport);

module.exports = router;
