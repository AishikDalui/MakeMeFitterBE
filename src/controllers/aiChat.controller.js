const AIChatService = require('../services/aiChatService');

class AIChatController {
  /**
   * POST /api/v1/ai/chat
   */
  static async chatWithFitnessData(req, res, next) {
    try {
      const { query, timeframeDays = 30 } = req.body;
      const result = await AIChatService.askFitnessData(req.user.id, query, timeframeDays);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/ai/prompts
   */
  static async getPromptChips(req, res, next) {
    try {
      const prompts = AIChatService.getPromptChips();
      res.status(200).json({
        success: true,
        count: prompts.length,
        prompts,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = AIChatController;
