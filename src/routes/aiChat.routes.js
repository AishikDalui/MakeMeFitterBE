const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const AIChatController = require('../controllers/aiChat.controller');
const { chatQueryValidator } = require('../validators/aiChat.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

// Dedicated AI chat rate limiter (prevents LLM cost & DB compute DoS)
const aiChatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: {
    success: false,
    error: 'Too many AI chat requests. Please wait before asking again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(authenticate);

// Ask questions grounded in verified workout history
router.post('/chat', aiChatLimiter, chatQueryValidator, validate, AIChatController.chatWithFitnessData);

// Fetch pre-built prompt discovery chips
router.get('/prompts', AIChatController.getPromptChips);

module.exports = router;
