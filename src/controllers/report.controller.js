const { WeeklyReportModel } = require('../models/weeklyReport.model');
const { addWeeklyReportJob } = require('../queues/weeklyReportQueue');

class ReportController {
  /**
   * GET /api/v1/reports/weekly
   */
  static async listWeeklyReports(req, res, next) {
    try {
      const limit = req.query.limit || 10;
      const reports = await WeeklyReportModel.findByUserId(req.user.id, limit);

      res.status(200).json({
        success: true,
        count: reports.length,
        reports,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/weekly/latest
   */
  static async getLatestWeeklyReport(req, res, next) {
    try {
      const report = await WeeklyReportModel.findLatestByUserId(req.user.id);
      if (!report) {
        return res.status(404).json({
          success: false,
          message: 'No weekly reports found for this user',
        });
      }

      res.status(200).json({
        success: true,
        report,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/weekly/:id
   */
  static async getWeeklyReportById(req, res, next) {
    try {
      const { id } = req.params;
      const report = await WeeklyReportModel.findById(id, req.user.id);

      if (!report) {
        return res.status(404).json({
          success: false,
          message: 'Weekly report not found',
        });
      }

      res.status(200).json({
        success: true,
        report,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/reports/weekly/generate
   */
  static async generateWeeklyReport(req, res, next) {
    try {
      const { weekStartDate, async } = req.body;

      if (async) {
        const job = await addWeeklyReportJob(req.user.id, weekStartDate);
        return res.status(202).json({
          success: true,
          message: 'Weekly report generation queued successfully',
          jobId: job.id,
          status: 'queued',
        });
      }

      const report = await WeeklyReportModel.generateForUser(req.user.id, weekStartDate);

      res.status(201).json({
        success: true,
        message: 'Weekly report generated successfully',
        report,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = ReportController;
