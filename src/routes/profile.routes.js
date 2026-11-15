const express = require('express');
const router = express.Router();
const profileController = require('../controllers/profile.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const { profileValidation } = require('../validators/profile.validator');

// All profile routes require authentication
router.use(authenticate);

router.get('/', profileController.getProfile);
router.post('/', profileValidation, validate, profileController.saveProfile);
router.patch('/', profileValidation, validate, profileController.patchProfile);

module.exports = router;
