const { UserModel } = require('../models/user.model');
const { sanitizeUser } = require('../utils/jwt.utils');

/**
 * GET /api/v1/profile
 * Get current user's profile and fitness goals
 */
async function getProfile(req, res, next) {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Profile not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: {
        profile: sanitizeUser(user),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/profile
 * Save or complete user profile / fitness goals
 */
async function saveProfile(req, res, next) {
  try {
    const {
      firstName,
      lastName,
      experienceLevel,
      unitPref,
      primaryGoal,
      trainingAgeMonths,
    } = req.body;

    const updatedUser = await UserModel.updateProfile(req.user.id, {
      firstName,
      lastName,
      experienceLevel,
      unitPref,
      primaryGoal,
      trainingAgeMonths,
    });

    res.status(200).json({
      success: true,
      message: 'Profile saved successfully.',
      data: {
        profile: sanitizeUser(updatedUser),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/profile
 * Partially update user profile / fitness goals
 */
async function patchProfile(req, res, next) {
  try {
    const allowedFields = [
      'firstName',
      'lastName',
      'experienceLevel',
      'unitPref',
      'primaryGoal',
      'trainingAgeMonths',
    ];

    const fieldsToUpdate = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        fieldsToUpdate[field] = req.body[field];
      }
    }

    if (Object.keys(fieldsToUpdate).length === 0) {
      return res.status(400).json({
        success: false,
        error: 'No valid profile fields provided for update.',
      });
    }

    const updatedUser = await UserModel.updateProfile(req.user.id, fieldsToUpdate);

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      data: {
        profile: sanitizeUser(updatedUser),
      },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getProfile,
  saveProfile,
  patchProfile,
};
