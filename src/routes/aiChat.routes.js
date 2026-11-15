const express = require('express');
const router = express.Router();
const AIChatController = require('../controllers/aiChat.controller');
const { chatQueryValidator } = require('../validators/aiChat.validator');
const { validate } = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// Ask questions grounded in verified workout history
router.post('/chat', chatQueryValidator, validate, AIChatController.chatWithFitnessData);

// Fetch pre-built prompt discovery chips
router.get('/prompts', AIChatController.getPromptChips);

module.exports = router;
