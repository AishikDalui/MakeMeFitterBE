const { RecoveryModel } = require('../models/recovery.model');
const CorrelationEngine = require('../services/correlationEngine');

class RecoveryController {
  /**
   * POST /api/v1/recovery
   * Log or update daily recovery record
   */
  static async logRecovery(req, res, next) {
    try {
      const record = await RecoveryModel.upsert(req.user.id, req.body);
      res.status(200).json({
        success: true,
        message: 'Daily recovery log saved successfully',
        data: record,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/recovery
   * List recovery logs with date range filtering
   */
  static async listRecoveryLogs(req, res, next) {
    try {
      const logs = await RecoveryModel.findByUserId(req.user.id, req.query);
      res.status(200).json({
        success: true,
        count: logs.length,
        data: logs,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/recovery/today
   * Get today's recovery check-in or latest
   */
  static async getTodayRecovery(req, res, next) {
    try {
      const today = new Date().toISOString().split('T')[0];
      let log = await RecoveryModel.findByDate(req.user.id, today);

      if (!log) {
        log = await RecoveryModel.getLatest(req.user.id);
      }

      if (!log) {
        return res.status(200).json({
          success: true,
          message: 'No recovery logs found. Check-in today to see your readiness score.',
          data: null,
        });
      }

      res.status(200).json({
        success: true,
        data: log,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/recovery/readiness
   * Get 0-100 readiness score and training recommendation
   */
  static async getReadiness(req, res, next) {
    try {
      const today = new Date().toISOString().split('T')[0];
      let log = await RecoveryModel.findByDate(req.user.id, today);

      if (!log) {
        log = await RecoveryModel.getLatest(req.user.id);
      }

      if (!log) {
        return res.status(200).json({
          success: true,
          data: {
            hasCheckedInToday: false,
            readiness: {
              score: 75,
              tier: 'Good',
              recommendation: 'Baseline readiness assumed. Log your sleep and soreness for personalized training targets.',
              breakdown: { sleepPoints: 35, energyPoints: 18, sorenessPoints: 22 },
            },
          },
        });
      }

      const logDateStr = log.log_date instanceof Date
        ? log.log_date.toISOString().split('T')[0]
        : String(log.log_date).split('T')[0];

      res.status(200).json({
        success: true,
        data: {
          hasCheckedInToday: logDateStr === today,
          logDate: logDateStr,
          readiness: log.readiness,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/recovery/correlations
   * Cross-reference workouts with sleep & soreness
   */
  static async getCorrelations(req, res, next) {
    try {
      const lookbackDays = parseInt(req.query.lookbackDays, 10) || 60;
      const correlations = await CorrelationEngine.analyzeUserCorrelations(req.user.id, lookbackDays);

      res.status(200).json({
        success: true,
        data: correlations,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = RecoveryController;
