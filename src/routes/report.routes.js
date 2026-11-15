const express = require('express');
const router = express.Router();
const ReportController = require('../controllers/report.controller');
const {
  listReportsValidator,
  getReportByIdValidator,
  generateReportValidator,
} = require('../validators/report.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// List past weekly reports
router.get('/weekly', listReportsValidator, validate, ReportController.listWeeklyReports);

// Get latest weekly report
router.get('/weekly/latest', ReportController.getLatestWeeklyReport);

// Get single report by ID
router.get('/weekly/:id', getReportByIdValidator, validate, ReportController.getWeeklyReportById);

// On-demand weekly report generation
router.post('/weekly/generate', generateReportValidator, validate, ReportController.generateWeeklyReport);

module.exports = router;
