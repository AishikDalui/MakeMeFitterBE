const { ExerciseModel } = require('../models/exercise.model');

/**
 * GET /api/v1/exercises
 * Search and filter exercises with pagination
 * Query params: search, muscle, equipment, is_unilateral, page, limit
 */
async function searchExercises(req, res, next) {
  try {
    const {
      search,
      muscle,
      equipment,
      is_unilateral: isUnilateral,
      page = 1,
      limit = 20,
    } = req.query;

    const result = await ExerciseModel.search({
      search,
      muscle,
      equipment,
      isUnilateral,
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 20,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/exercises/:id
 * Get a single exercise by ID
 */
async function getExerciseById(req, res, next) {
  try {
    const { id } = req.params;
    const exercise = await ExerciseModel.findById(id);

    if (!exercise) {
      return res.status(404).json({
        success: false,
        error: 'Exercise not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: { exercise },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/exercises/meta/muscle-groups
 * Get all distinct muscle groups in the database
 */
async function getMuscleGroups(req, res, next) {
  try {
    const muscleGroups = await ExerciseModel.getMuscleGroups();
    res.status(200).json({
      success: true,
      data: { muscleGroups },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/exercises/meta/equipment-types
 * Get all distinct equipment types in the database
 */
async function getEquipmentTypes(req, res, next) {
  try {
    const equipmentTypes = await ExerciseModel.getEquipmentTypes();
    res.status(200).json({
      success: true,
      data: { equipmentTypes },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  searchExercises,
  getExerciseById,
  getMuscleGroups,
  getEquipmentTypes,
};
