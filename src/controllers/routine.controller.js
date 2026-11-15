const { RoutineModel } = require('../models/routine.model');

/**
 * POST /api/v1/routines
 * Create a new routine with optional exercise list
 */
async function createRoutine(req, res, next) {
  try {
    const { name, description, exercises } = req.body;
    const routine = await RoutineModel.create({
      userId: req.user.id,
      name,
      description,
      exercises,
    });

    res.status(201).json({
      success: true,
      message: 'Routine created successfully.',
      data: { routine },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/routines
 * List all routines for the authenticated user
 */
async function listRoutines(req, res, next) {
  try {
    const routines = await RoutineModel.findByUserId(req.user.id);

    res.status(200).json({
      success: true,
      data: { routines },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/routines/:id
 * Get single routine with all nested exercises
 */
async function getRoutineById(req, res, next) {
  try {
    const routine = await RoutineModel.findById(req.params.id, req.user.id);

    if (!routine) {
      return res.status(404).json({
        success: false,
        error: 'Routine not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: { routine },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT/PATCH /api/v1/routines/:id
 * Update a routine's metadata and/or replace exercise items
 */
async function updateRoutine(req, res, next) {
  try {
    const { name, description, exercises } = req.body;
    const updated = await RoutineModel.update(req.params.id, req.user.id, {
      name,
      description,
      exercises,
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Routine not found.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Routine updated successfully.',
      data: { routine: updated },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/routines/:id
 * Delete a routine
 */
async function deleteRoutine(req, res, next) {
  try {
    const deleted = await RoutineModel.delete(req.params.id, req.user.id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Routine not found.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Routine deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createRoutine,
  listRoutines,
  getRoutineById,
  updateRoutine,
  deleteRoutine,
};
