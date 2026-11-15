const { AnalyticsModel } = require('../models/analytics.model');

/**
 * GET /api/v1/analytics/overview
 * Overview time-series data for volume load, muscle distribution, consistency, and strength (BE-303)
 */
async function getOverview(req, res, next) {
  try {
    const { timeframe = '30d' } = req.query;
    const overview = await AnalyticsModel.getOverview(req.user.id, { timeframe });

    res.status(200).json({
      success: true,
      data: overview,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/analytics/overload/:exerciseId
 * Progressive overload coach target and plateau detection for an exercise (BE-302)
 */
async function getOverloadRecommendation(req, res, next) {
  try {
    const exerciseId = parseInt(req.params.exerciseId, 10);
    const { targetReps = 8 } = req.query;

    const recommendation = await AnalyticsModel.getOverloadRecommendation(
      req.user.id,
      exerciseId,
      { targetReps: parseInt(targetReps, 10) }
    );

    if (!recommendation) {
      return res.status(404).json({
        success: false,
        error: 'Exercise not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: recommendation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/analytics/strength/:exerciseId
 * Strength curve and PR milestones for a single exercise over time (BE-303)
 */
async function getStrengthCurve(req, res, next) {
  try {
    const exerciseId = parseInt(req.params.exerciseId, 10);
    const { timeframe = '30d' } = req.query;

    const curve = await AnalyticsModel.getStrengthCurve(req.user.id, exerciseId, {
      timeframe,
    });

    if (!curve) {
      return res.status(404).json({
        success: false,
        error: 'Exercise not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: curve,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getOverview,
  getOverloadRecommendation,
  getStrengthCurve,
};
