const { MilestoneModel } = require('../models/milestone.model');

class MilestoneController {
  /**
   * GET /api/v1/milestones
   * Comprehensive milestone package for user
   */
  static async getMilestonesOverview(req, res, next) {
    try {
      const overview = await MilestoneModel.getMilestonesOverview(req.user.id);
      res.status(200).json({
        success: true,
        data: overview,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/milestones/pr/:exerciseId
   * Shareable PR celebration card metadata
   */
  static async getPRMilestone(req, res, next) {
    try {
      const { exerciseId } = req.params;
      const milestone = await MilestoneModel.getExercisePRMilestone(req.user.id, exerciseId);

      if (!milestone) {
        return res.status(404).json({
          success: false,
          message: 'No personal record or workout sets found for this exercise',
        });
      }

      res.status(200).json({
        success: true,
        data: milestone,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/milestones/streak
   * Consistency streak metrics
   */
  static async getStreakMilestone(req, res, next) {
    try {
      const streak = await MilestoneModel.getConsistencyStreak(req.user.id);
      res.status(200).json({
        success: true,
        data: streak,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = MilestoneController;
